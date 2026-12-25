import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { Map } from "../entities/map.js";
import { serializeMap } from "../parsers/map-writer.js";
import { createRequestHandler } from "./request-handler.js";

const HOST = "127.0.0.1";
const OPEN_FILES_FOLDER = "/dev/fd";
const CLIENT_TIMEOUT_MS = 2000;
const LARGE_FILE_BYTES = 20 * 1024 * 1024;
const MAP_BODY = serializeMap(new Map(128, 12, 96, Array.from({ length: 12288 }, () => Array(12).fill(6))));

describe("createRequestHandler: disk and connection problems", () => {
  let sandbox;
  let rootFolder;
  let outsideFolder;
  let editedFolder;
  let server;
  let port;

  const send = ({ method = "GET", path, headers = {}, body }) =>
    new Promise((resolve, reject) => {
      const clientRequest = httpRequest({ host: HOST, port, method, path, headers }, (response) => {
        const chunks = [];

        response.on("data", (chunk) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () =>
          resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })
        );
      });

      clientRequest.setTimeout(CLIENT_TIMEOUT_MS, () => clientRequest.destroy(new Error("No complete answer")));
      clientRequest.on("error", reject);
      clientRequest.end(body);
    });

  const save = (name, body = MAP_BODY) =>
    send({
      method: "PUT",
      path: `/api/edited/${name}`,
      headers: { "Content-Type": "application/octet-stream", "Content-Length": body.length },
      body,
    });

  const listFiles = async () => JSON.parse((await send({ path: "/api/files" })).body);

  beforeEach(async () => {
    sandbox = await mkdtemp(join(tmpdir(), "syndicate-robust-"));
    rootFolder = join(sandbox, "root");
    outsideFolder = join(sandbox, "outside");
    editedFolder = join(rootFolder, "output", "edited");

    await mkdir(join(rootFolder, "data"), { recursive: true });
    await mkdir(outsideFolder);
    await writeFile(join(rootFolder, "data", "MAP01.DAT"), "map");
    await writeFile(join(outsideFolder, "secret.txt"), "secret");
  });

  before(async () => {
    server = createServer((request, response) => createRequestHandler(rootFolder)(request, response));
    await new Promise((resolve) => server.listen(0, HOST, resolve));
    port = server.address().port;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const removeSandbox = () => rm(sandbox, { recursive: true, force: true });

  describe("files that change", () => {
    it("sends the length and the bytes of the same file while a writer replaces it", async (t) => {
      t.after(removeSandbox);
      await mkdir(editedFolder, { recursive: true });

      const filePath = join(editedFolder, "MAP01.DAT");
      const replaceWith = async (size) => {
        await writeFile(`${filePath}.next`, new Uint8Array(size));
        await rename(`${filePath}.next`, filePath);
      };
      let isReading = true;
      const writeUntilRead = async () => {
        while (isReading) {
          await replaceWith(10);
          await replaceWith(190000);
        }
      };

      await replaceWith(10);

      const writer = writeUntilRead();

      try {
        for (let index = 0; index < 1000; index++) {
          const { status, headers, body } = await send({ path: "/edited/MAP01.DAT" });

          assert.equal(status, 200);
          assert.equal(String(body.length), headers["content-length"]);
        }
      } finally {
        isReading = false;
        await writer;
      }
    });

    it("closes the file after a GET, a HEAD, a folder and a download that the client stops", async (t) => {
      t.after(removeSandbox);
      await mkdir(join(rootFolder, "data", "folder"));
      await writeFile(join(rootFolder, "data", "LARGE.DAT"), new Uint8Array(LARGE_FILE_BYTES));

      const countOpenFiles = async () => (await readdir(OPEN_FILES_FOLDER)).length;
      const before = await countOpenFiles();

      for (let index = 0; index < 40; index++) {
        await send({ path: "/data/MAP01.DAT" });
        await send({ method: "HEAD", path: "/data/MAP01.DAT" });
        await send({ path: "/data/folder" });
        await stopDownload("/data/LARGE.DAT");
      }

      await delay(100);

      assert.ok((await countOpenFiles()) < before + 20);
    });
  });

  const stopDownload = async (path) => {
    const clientRequest = httpRequest({ host: HOST, port, path, agent: false }).end();
    const [response] = await once(clientRequest, "response");

    await once(response, "data");
    response.on("error", () => {});
    clientRequest.destroy();
  };

  describe("symlinks", () => {
    it("answers 404 for a symlink to a file or a folder outside the root", async (t) => {
      t.after(removeSandbox);
      await symlink(join(outsideFolder, "secret.txt"), join(rootFolder, "data", "LEAK.DAT"));
      await symlink(outsideFolder, join(rootFolder, "data", "leak"));

      assert.equal((await send({ path: "/data/LEAK.DAT" })).status, 404);
      assert.equal((await send({ path: "/data/leak/secret.txt" })).status, 404);
    });

    it("answers 404 for a symlink to a folder whose name starts with the name of the root", async (t) => {
      t.after(removeSandbox);
      await mkdir(`${rootFolder}-other`);
      await writeFile(join(`${rootFolder}-other`, "secret.txt"), "secret");
      await symlink(`${rootFolder}-other`, join(rootFolder, "data", "leak"));

      assert.equal((await send({ path: "/data/leak/secret.txt" })).status, 404);
    });

    it("serves the three package through its pnpm symlink inside the root", async (t) => {
      t.after(removeSandbox);

      const packageFolder = join(rootFolder, "node_modules", ".pnpm", "three@1", "node_modules", "three");

      await mkdir(join(packageFolder, "build"), { recursive: true });
      await writeFile(join(packageFolder, "build", "three.module.js"), "export {};");
      await symlink(".pnpm/three@1/node_modules/three", join(rootFolder, "node_modules", "three"));

      const response = await send({ path: "/node_modules/three/build/three.module.js" });

      assert.equal(response.status, 200);
      assert.equal(response.body.toString(), "export {};");
    });

    it("refuses a save when output/edited is a symlink out of the root, and lists none of its files", async (t) => {
      t.after(removeSandbox);
      await mkdir(join(rootFolder, "output"));
      await symlink(outsideFolder, editedFolder);
      await writeFile(join(outsideFolder, "MAP03.DAT"), "map");

      assert.equal((await save("MAP02.DAT")).status, 403);
      assert.deepEqual((await readdir(outsideFolder)).sort(), ["MAP03.DAT", "secret.txt"]);
      assert.deepEqual((await listFiles()).editedMaps, []);
    });

    it("creates no folder outside the root when output is a symlink", async (t) => {
      t.after(removeSandbox);
      await symlink(outsideFolder, join(rootFolder, "output"));

      assert.equal((await save("MAP02.DAT")).status, 403);
      assert.deepEqual(await readdir(outsideFolder), ["secret.txt"]);
    });

    it("replaces an edited file that is a symlink and does not write through it", async (t) => {
      t.after(removeSandbox);
      await mkdir(editedFolder, { recursive: true });
      await symlink(join(outsideFolder, "secret.txt"), join(editedFolder, "MAP02.DAT"));

      assert.equal((await save("MAP02.DAT")).status, 200);
      assert.equal(await readFile(join(outsideFolder, "secret.txt"), "utf8"), "secret");
    });
  });

  describe("host", () => {
    it("answers 403 to a foreign Host on each kind of request", async (t) => {
      t.after(removeSandbox);

      const headers = { Host: `evil.example:${port}` };
      const requests = [
        { path: "/data/MAP01.DAT" },
        { path: "/api/files" },
        { path: "/edited/MAP01.DAT" },
        { method: "HEAD", path: "/data/MAP01.DAT" },
        { method: "POST", path: "/data/MAP01.DAT" },
      ];
      const responses = await Promise.all(requests.map((request) => send({ ...request, headers })));

      assert.deepEqual(responses.map(({ status }) => status), [403, 403, 403, 403, 403]);
      assert.equal(responses[0].body.toString(), "Forbidden");
    });

    it("serves a file to localhost", async (t) => {
      t.after(removeSandbox);

      const response = await send({ path: "/data/MAP01.DAT", headers: { Host: `localhost:${port}` } });

      assert.equal(response.status, 200);
    });
  });

  describe("map body", () => {
    it("answers 400 to a body that is not a map, and writes nothing", async (t) => {
      t.after(removeSandbox);

      const bodies = [new Uint8Array(0), new Uint8Array(1), new Uint8Array(49176), MAP_BODY.slice(0, -1)];
      const responses = await Promise.all(bodies.map((body) => save("MAP02.DAT", body)));

      assert.deepEqual(responses.map(({ status }) => status), [400, 400, 400, 400]);
      assert.deepEqual((await listFiles()).editedMaps, []);
    });
  });

  describe("listing", () => {
    it("does not list a folder that has the name of a game file", async (t) => {
      t.after(removeSandbox);
      await mkdir(join(editedFolder, "MAP09.DAT"), { recursive: true });
      await writeFile(join(editedFolder, "MAP10.DAT"), "map");
      await mkdir(join(rootFolder, "data", "MAP09.DAT"));

      const files = await listFiles();

      assert.deepEqual(files.maps, ["MAP01.DAT"]);
      assert.deepEqual(files.editedMaps, ["MAP10.DAT"]);
    });

    it("answers 500 when the edited folder cannot be read for a reason other than its absence", async (t) => {
      t.after(removeSandbox);
      t.mock.method(console, "error", () => {});
      await mkdir(join(rootFolder, "output"));
      await writeFile(editedFolder, "a file, not a folder");

      assert.equal((await send({ path: "/api/files" })).status, 500);
    });
  });

  describe("errors and log", () => {
    it("answers 500, logs the error and removes the temporary file when a save fails", async (t) => {
      t.after(removeSandbox);

      const log = t.mock.method(console, "error", () => {});

      await mkdir(join(editedFolder, "MAP09.DAT"), { recursive: true });

      const response = await save("MAP09.DAT");

      assert.equal(response.status, 500);
      assert.equal(response.body.toString(), "Internal server error");
      assert.deepEqual(await readdir(editedFolder), ["MAP09.DAT"]);
      assert.equal(log.mock.callCount(), 1);
      assert.equal(log.mock.calls[0].arguments[0], "PUT /api/edited/MAP09.DAT:");
    });

    it("answers 500 and logs the error when a file exists but cannot be opened", async (t) => {
      t.after(removeSandbox);

      const log = t.mock.method(console, "error", () => {});

      await symlink("LOOP.DAT", join(rootFolder, "data", "LOOP.DAT"));

      assert.equal((await send({ path: "/data/LOOP.DAT" })).status, 500);
      assert.equal(log.mock.callCount(), 1);
      assert.equal(log.mock.calls[0].arguments[1].code, "ELOOP");
    });

    it("logs nothing when the client stops a download", async (t) => {
      t.after(removeSandbox);

      const log = t.mock.method(console, "error", () => {});

      await writeFile(join(rootFolder, "data", "LARGE.DAT"), new Uint8Array(LARGE_FILE_BYTES));
      await stopDownload("/data/LARGE.DAT");
      await delay(200);

      assert.equal(log.mock.callCount(), 0);
    });

    it("logs nothing and writes nothing when the client stops a save", async (t) => {
      t.after(removeSandbox);

      const log = t.mock.method(console, "error", () => {});
      const clientRequest = httpRequest({
        host: HOST,
        port,
        method: "PUT",
        path: "/api/edited/MAP02.DAT",
        headers: { "Content-Type": "application/octet-stream", "Content-Length": MAP_BODY.length },
      });

      clientRequest.on("error", () => {});
      clientRequest.write(MAP_BODY.slice(0, 1000));
      await delay(100);
      clientRequest.destroy();
      await delay(200);

      assert.equal(log.mock.callCount(), 0);
      assert.deepEqual((await listFiles()).editedMaps, []);
    });
  });

  describe("headers", () => {
    it("forbids the cache and content sniffing on each kind of answer", async (t) => {
      t.after(removeSandbox);

      const responses = await Promise.all([
        send({ path: "/data/MAP01.DAT" }),
        send({ path: "/api/files" }),
        send({ path: "/data/MISSING.DAT" }),
        send({ method: "POST", path: "/api/files" }),
        send({ path: "/api/files", headers: { Host: "evil.example" } }),
      ]);

      assert.deepEqual(responses.map(({ status }) => status), [200, 200, 404, 405, 403]);
      responses.forEach(({ headers }) => {
        assert.equal(headers["cache-control"], "no-store");
        assert.equal(headers["x-content-type-options"], "nosniff");
      });
    });

    it("names the accepted methods of the path in the Allow header of a 405 answer", async (t) => {
      t.after(removeSandbox);

      const read = await send({ method: "POST", path: "/data/MAP01.DAT" });
      const edited = await send({ method: "DELETE", path: "/api/edited/MAP01.DAT" });

      assert.deepEqual([read.status, read.headers.allow], [405, "GET, HEAD"]);
      assert.deepEqual([edited.status, edited.headers.allow], [405, "PUT"]);
    });
  });
});
