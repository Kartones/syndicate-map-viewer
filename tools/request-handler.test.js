import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    });
  });
});
