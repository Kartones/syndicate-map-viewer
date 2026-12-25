import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Map } from "../entities/map.js";
import { serializeMap } from "../parsers/map-writer.js";
import { createRequestHandler } from "./request-handler.js";

const HOST = "127.0.0.1";
const MAP_BYTES = new Uint8Array([1, 2, 3, 4, 5]);
const MAIN_SOURCE = "export const viewer = true;\n";

describe("createRequestHandler", () => {
  let rootFolder;
  let server;
  let baseUrl;

  before(async () => {
    rootFolder = await mkdtemp(join(tmpdir(), "syndicate-viewer-"));
    await mkdir(join(rootFolder, "web"));
    await mkdir(join(rootFolder, "data", "folder"), { recursive: true });
    await writeFile(join(rootFolder, "web", "index.html"), "<!DOCTYPE html><title>viewer</title>");
    await writeFile(join(rootFolder, "web", "main.js"), MAIN_SOURCE);
    await writeFile(join(rootFolder, "data", "MAP01.DAT"), MAP_BYTES);
    await writeFile(join(rootFolder, "data", "HPAL01.DAT"), "");
    await writeFile(join(rootFolder, "data", "GAME01.DAT"), "");
    await writeFile(join(rootFolder, "secret.json"), "{}");

    server = createServer(createRequestHandler(rootFolder));
    await new Promise((resolve) => server.listen(0, HOST, resolve));
    baseUrl = `http://${HOST}:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(rootFolder, { recursive: true, force: true });
  });

  it("serves the viewer page at the root", async () => {
    const response = await fetch(`${baseUrl}/`);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.match(await response.text(), /<title>viewer<\/title>/);
  });

  it("serves an allowed file with a query string, with its content type and bytes", async () => {
    const moduleResponse = await fetch(`${baseUrl}/web/main.js?cache=1`);
    const dataResponse = await fetch(`${baseUrl}/data/MAP01.DAT?x=1`);

    assert.equal(moduleResponse.status, 200);
    assert.equal(moduleResponse.headers.get("content-type"), "text/javascript; charset=utf-8");
    assert.equal(await moduleResponse.text(), MAIN_SOURCE);
    assert.equal(dataResponse.headers.get("content-type"), "application/octet-stream");
    assert.deepEqual(new Uint8Array(await dataResponse.arrayBuffer()), MAP_BYTES);
  });

  it("answers HEAD with the headers of the file and no body", async () => {
    const response = await fetch(`${baseUrl}/data/MAP01.DAT`, { method: "HEAD" });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-length"), "5");
    assert.equal((await response.arrayBuffer()).byteLength, 0);
  });

  it("rejects methods other than GET and HEAD", async () => {
    const response = await fetch(`${baseUrl}/web/main.js`, { method: "POST", body: "x" });

    assert.equal(response.status, 405);
  });

  it("answers 404 for a folder, a missing file and a path outside the allow-list", async () => {
    const statuses = await Promise.all(
      ["/data/folder", "/web/missing.js", "/secret.json"].map(async (path) => (await fetch(`${baseUrl}${path}`)).status)
    );

    assert.deepEqual(statuses, [404, 404, 404]);
  });

  it("lists the map, palette and game files of the data folder", async () => {
    const response = await fetch(`${baseUrl}/api/files`);

    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    assert.deepEqual(await response.json(), {
      maps: ["MAP01.DAT"],
      palettes: ["HPAL01.DAT"],
      games: ["GAME01.DAT"],
      editedMaps: [],
      editedGames: [],
    });
  });
});

const OCTET_STREAM = "application/octet-stream";
const MAX_SAVE_BYTES = 196620;
const COLUMN_COUNT = 12288;

const createMapBody = (createStack) =>
  serializeMap(new Map(128, 12, 96, Array.from({ length: COLUMN_COUNT }, (_, index) => createStack(index))));
const createUniformMapBody = (tile) => createMapBody(() => Array(12).fill(tile));
const createLargestMapBody = () => createMapBody((index) => [index & 0xff, index >> 8, ...Array(10).fill(0)]);

const EDITED_BYTES = createUniformMapBody(9);
const NO_BODY = null;

// node:http sends a body without its length for some methods, such as DELETE, so the tests always declare it
const lengthHeader = (body) => (body === NO_BODY ? {} : { "Content-Length": body.length });

describe("createRequestHandler: edited files", () => {
  let rootFolder;
  let editedFolder;
  let server;
  let port;

  /*
    node:http does not normalize the path and lets a test set the Host and Origin headers, which fetch does not
  */
  const send = ({ method = "PUT", path = "/api/edited/MAP01.DAT", headers = {}, body = EDITED_BYTES }) =>
    new Promise((resolve, reject) => {
      const clientRequest = httpRequest(
        { host: HOST, port, method, path, headers: { "Content-Type": OCTET_STREAM, ...lengthHeader(body), ...headers } },
        (response) => {
          const chunks = [];

          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () => resolve({ status: response.statusCode, body: Buffer.concat(chunks) }));
        }
      );

      clientRequest.on("error", reject);
      clientRequest.end(body);
    });

  const listEditedFolder = async () => (await readdir(editedFolder).catch(() => [])).sort();

  before(async () => {
    rootFolder = await mkdtemp(join(tmpdir(), "syndicate-editor-"));
    editedFolder = join(rootFolder, "output", "edited");
    await mkdir(join(rootFolder, "web"));
    await mkdir(join(rootFolder, "data"));
    await writeFile(join(rootFolder, "web", "main.js"), MAIN_SOURCE);
    await writeFile(join(rootFolder, "data", "MAP01.DAT"), MAP_BYTES);

    server = createServer(createRequestHandler(rootFolder));
    await new Promise((resolve) => server.listen(0, HOST, resolve));
    port = server.address().port;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(rootFolder, { recursive: true, force: true });
  });

  it("lists no edited map and serves no edited file before the first save", async () => {
    const response = await fetch(`http://${HOST}:${port}/api/files`);

    assert.deepEqual((await response.json()).editedMaps, []);
    assert.equal((await send({ method: "GET", path: "/edited/MAP01.DAT", body: NO_BODY })).status, 404);
  });

  it("writes the body of a PUT to output/edited and leaves no temporary file and the data folder as it was", async () => {
    const response = await send({});

    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await readFile(join(editedFolder, "MAP01.DAT"))), EDITED_BYTES);
    assert.deepEqual(await listEditedFolder(), ["MAP01.DAT"]);
    assert.deepEqual(new Uint8Array(await readFile(join(rootFolder, "data", "MAP01.DAT"))), MAP_BYTES);
  });

  it("replaces an edited file that exists", async () => {
    await send({ path: "/api/edited/MAP02.DAT", body: createLargestMapBody() });
    await send({ path: "/api/edited/MAP02.DAT?x=1", body: createUniformMapBody(2) });

    assert.deepEqual(new Uint8Array(await readFile(join(editedFolder, "MAP02.DAT"))), new Uint8Array(createUniformMapBody(2)));
  });

  it("serves an edited file with GET and HEAD, and lists the edited maps", async () => {
    await send({ path: "/api/edited/MAP03.DAT" });

    const getResponse = await send({ method: "GET", path: "/edited/MAP03.DAT", body: NO_BODY });
    const headResponse = await send({ method: "HEAD", path: "/edited/MAP03.DAT", body: NO_BODY });
    const files = await (await fetch(`http://${HOST}:${port}/api/files`)).json();

    assert.equal(getResponse.status, 200);
    assert.deepEqual(new Uint8Array(getResponse.body), EDITED_BYTES);
    assert.deepEqual([headResponse.status, headResponse.body.length], [200, 0]);
    assert.ok(files.editedMaps.includes("MAP03.DAT"));
    assert.deepEqual(files.maps, ["MAP01.DAT"]);
  });

  it("does not serve a file of the edited folder whose name is not an editable name, or through another path", async () => {
    await mkdir(editedFolder, { recursive: true });
    await writeFile(join(editedFolder, "notes.txt"), "private");
    await send({ path: "/api/edited/MAP04.DAT" });

    const paths = ["/edited/notes.txt", "/edited/MAP77.DAT", "/output/edited/MAP04.DAT", "/edited/..%2F..%2Fdata%2FMAP01.DAT"];
    const statuses = await Promise.all(
      paths.map(async (path) => (await send({ method: "GET", path, body: NO_BODY })).status)
    );

    assert.deepEqual(statuses, [404, 404, 404, 404]);
  });

  it("rejects a name that is not an editable name and writes nothing", async () => {
    const before = await listEditedFolder();
    const names = [
      "MAP1.DAT",
      "GAME1.DAT",
      "HBLK01.DAT",
      "MAP05.DAT.bak",
      "map05.dat",
      "../MAP05.DAT",
      "..%2FMAP05.DAT",
      "..%2F..%2Fdata%2FMAP01.DAT",
      "sub/MAP05.DAT",
      "MAP%25305.DAT",
      "",
    ];

    const statuses = await Promise.all(
      names.map(async (name) => (await send({ path: `/api/edited/${name}` })).status)
    );

    assert.deepEqual(statuses, names.map(() => 404));
    assert.deepEqual(await listEditedFolder(), before);
    assert.deepEqual(new Uint8Array(await readFile(join(rootFolder, "data", "MAP01.DAT"))), MAP_BYTES);
    assert.deepEqual((await readdir(rootFolder)).sort(), ["data", "output", "web"]);
  });

  it("accepts a body of the largest map size and rejects a larger body with 413", async () => {
    const largest = await send({ path: "/api/edited/MAP06.DAT", body: createLargestMapBody() });
    const tooLarge = await send({ path: "/api/edited/MAP07.DAT", body: new Uint8Array(MAX_SAVE_BYTES + 1) });

    assert.equal(largest.status, 200);
    assert.equal((await readFile(join(editedFolder, "MAP06.DAT"))).length, 196620);
    assert.equal(tooLarge.status, 413);
    assert.ok(!(await listEditedFolder()).includes("MAP07.DAT"));
  });

  it("rejects a larger body that does not declare its length", async () => {
    const response = await new Promise((resolve, reject) => {
      const clientRequest = httpRequest(
        { host: HOST, port, method: "PUT", path: "/api/edited/MAP08.DAT", headers: { "Content-Type": OCTET_STREAM } },
        (serverResponse) => resolve(serverResponse.resume())
      );

      clientRequest.on("error", reject);
      clientRequest.write(new Uint8Array(MAX_SAVE_BYTES));
      clientRequest.end(new Uint8Array(1));
    });

    assert.equal(response.statusCode, 413);
    assert.deepEqual((await listEditedFolder()).filter((name) => name.includes("MAP08")), []);
  });

  it("closes the connection with no answer and writes nothing for a body above 8 MiB", async () => {
    await assert.rejects(send({ path: "/api/edited/MAP16.DAT", body: new Uint8Array(9 * 1024 * 1024) }));
    assert.ok(!(await listEditedFolder()).includes("MAP16.DAT"));
  });

  it("answers a refused request that has a body larger than the socket buffers", async () => {
    const body = new Uint8Array(2 * 1024 * 1024);
    const wrongMethod = await send({ method: "POST", path: "/web/main.js", body });
    const wrongName = await send({ path: "/api/edited/nope", body });

    assert.deepEqual([wrongMethod.status, wrongName.status], [405, 404]);
  });

  it("rejects a body that is not declared as application/octet-stream", async () => {
    const statuses = await Promise.all(
      ["text/plain", "application/json", "application/octet-stream-x", ""].map(
        async (contentType) => (await send({ path: "/api/edited/MAP09.DAT", headers: { "Content-Type": contentType } })).status
      )
    );

    assert.deepEqual(statuses, [415, 415, 415, 415]);
    assert.ok(!(await listEditedFolder()).includes("MAP09.DAT"));
  });

  it("accepts the origin of the server and rejects the origin of another site", async () => {
    const own = await send({ path: "/api/edited/MAP10.DAT", headers: { Origin: `http://${HOST}:${port}` } });
    const foreignOrigins = ["https://example.com", `https://${HOST}:${port}`, `http://${HOST}:${port + 1}`, "null"];
    const statuses = await Promise.all(
      foreignOrigins.map(async (origin) => (await send({ path: "/api/edited/MAP11.DAT", headers: { Origin: origin } })).status)
    );

    assert.equal(own.status, 200);
    assert.deepEqual(statuses, [403, 403, 403, 403]);
    assert.ok(!(await listEditedFolder()).includes("MAP11.DAT"));
  });

  it("accepts the server address and localhost as Host and rejects another host name or port", async () => {
    const localhost = await send({ path: "/api/edited/MAP12.DAT", headers: { Host: `localhost:${port}` } });
    const foreignHosts = [`evil.example:${port}`, "evil.example", `${HOST}:${port + 1}`, HOST];
    const statuses = await Promise.all(
      foreignHosts.map(async (host) => (await send({ path: "/api/edited/MAP13.DAT", headers: { Host: host } })).status)
    );

    assert.equal(localhost.status, 200);
    assert.deepEqual(statuses, [403, 403, 403, 403]);
    assert.ok(!(await listEditedFolder()).includes("MAP13.DAT"));
  });

  it("rejects an origin that does not match the Host header, also when both are local names", async () => {
    const response = await send({
      path: "/api/edited/MAP14.DAT",
      headers: { Host: `localhost:${port}`, Origin: `http://${HOST}:${port}` },
    });

    assert.equal(response.status, 403);
  });

  it("refuses a PUT to each other path and does not change the file", async () => {
    const paths = ["/web/main.js", "/data/MAP01.DAT", "/edited/MAP01.DAT", "/api/files", "/"];
    const statuses = await Promise.all(paths.map(async (path) => (await send({ path })).status));

    assert.deepEqual(statuses, [405, 405, 405, 405, 405]);
    assert.equal(await readFile(join(rootFolder, "web", "main.js"), "utf8"), MAIN_SOURCE);
    assert.deepEqual(new Uint8Array(await readFile(join(rootFolder, "data", "MAP01.DAT"))), MAP_BYTES);
  });

  it("writes a level of 116010 bytes, serves it and lists it as an edited level", async () => {
    const level = new Uint8Array(116010).fill(7);

    const saved = await send({ path: "/api/edited/GAME17.DAT", body: level });
    const read = await send({ method: "GET", path: "/edited/GAME17.DAT", body: NO_BODY });
    const files = await (await fetch(`http://${HOST}:${port}/api/files`)).json();

    assert.equal(saved.status, 200);
    assert.equal(Buffer.compare(read.body, level), 0);
    assert.deepEqual(files.editedGames, ["GAME17.DAT"]);
    assert.ok(!files.editedMaps.includes("GAME17.DAT"));
  });

  it("rejects a level body that does not have 116010 bytes, and writes nothing", async () => {
    const sizes = [0, 4, 116009, 116011, 196620];
    const statuses = await Promise.all(
      sizes.map(async (size) => (await send({ path: "/api/edited/GAME18.DAT", body: new Uint8Array(size) })).status)
    );
    const tooLarge = await send({ path: "/api/edited/GAME18.DAT", body: new Uint8Array(196621) });

    assert.deepEqual(statuses, [400, 400, 400, 400, 400]);
    assert.equal(tooLarge.status, 413);
    assert.ok(!(await listEditedFolder()).includes("GAME18.DAT"));
  });

  it("refuses the other methods on the save path", async () => {
    const statuses = await Promise.all(
      ["POST", "DELETE", "PATCH"].map(async (method) => (await send({ method, path: "/api/edited/MAP15.DAT" })).status)
    );

    assert.deepEqual(statuses, [405, 405, 405]);
    assert.ok(!(await listEditedFolder()).includes("MAP15.DAT"));
  });
});
