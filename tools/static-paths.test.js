import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { getContentType, groupDataFiles, resolveRequestPath } from "./static-paths.js";

describe("resolveRequestPath", () => {
  it("maps the root to the viewer page", () => {
    assert.equal(resolveRequestPath("/"), "web/index.html");
  });

  it("allows files inside the allow-listed folders", () => {
    const allowedPaths = [
      "/web/main.js",
      "/parsers/map-parser.js",
      "/entities/map.js",
      "/utils/assert.js",
      "/constants.js",
      "/node_modules/three/build/three.module.js",
      "/data/MAP01.DAT",
    ];

    allowedPaths.forEach((urlPath) => {
      assert.equal(resolveRequestPath(urlPath), urlPath.slice(1), urlPath);
    });
  });

  it("rejects paths outside the allow-list", () => {
    const forbiddenPaths = [
      "/package.json",
      "/readers/map.reader.js",
      "/node_modules/jimp/package.json",
      "/node_modules/three/package.json",
      "/node_modules/three/src/Three.js",
      "/constants.js/extra",
      "/webfoo/main.js",
      "/web",
      "/web/",
      "",
      "web/main.js",
    ];

    forbiddenPaths.forEach((urlPath) => {
      assert.equal(resolveRequestPath(urlPath), null, urlPath);
    });
  });

  it("rejects path traversal, plain or encoded", () => {
    const traversalPaths = [
      "/../package.json",
      "/web/../package.json",
      "/data/../../etc/passwd",
      "/web/%2e%2e/package.json",
      "/web/%2E%2E%2Fpackage.json",
      "/web/..%2fpackage.json",
      "/web/..\\package.json",
      "/web/%5c..%5cpackage.json",
      "/web/./main.js",
      "/web//main.js",
      "/data/..",
      "/web/%00/main.js",
    ];

    traversalPaths.forEach((urlPath) => {
      assert.equal(resolveRequestPath(urlPath), null, urlPath);
    });
  });

  it("rejects malformed percent encoding", () => {
    assert.equal(resolveRequestPath("/web/%E0%A4%A.js"), null);
  });

  it("decodes the path exactly once", () => {
    assert.equal(resolveRequestPath("/web/%252e%252e/package.json"), "web/%2e%2e/package.json");
  });

  it("rejects any path with a segment that starts with a dot", () => {
    const dotPaths = ["/data/.DS_Store", "/web/.hidden/main.js", "/data/%2eDS_Store", "/data/...", "/web/.main.js"];

    dotPaths.forEach((urlPath) => {
      assert.equal(resolveRequestPath(urlPath), null, urlPath);
    });
  });

  it("allows dots inside a segment", () => {
    assert.equal(resolveRequestPath("/data/MAP01.DAT.bak"), "data/MAP01.DAT.bak");
  });

  it("decodes harmless percent encoding", () => {
    assert.equal(resolveRequestPath("/data/MAP%301.DAT"), "data/MAP01.DAT");
  });
});

describe("getContentType", () => {
  it("serves modules as JavaScript so browsers accept them", () => {
    assert.equal(getContentType("web/main.js"), "text/javascript; charset=utf-8");
  });

  it("knows html and falls back to binary for game data", () => {
    assert.equal(getContentType("web/index.html"), "text/html; charset=utf-8");
    assert.equal(getContentType("data/MAP01.DAT"), "application/octet-stream");
  });
});

describe("groupDataFiles", () => {
  it("returns sorted map, palette and game file names only", () => {
    const fileNames = ["MAP10.DAT", "HPAL02.DAT", "GAME10.DAT", "MAP02.DAT", "HPAL01.DAT", "HBLK01.DAT", "MAP01.DAT.bak", "HPOINTER.DAT", "GAME01.DAT", "GAMEXX.DAT"];

    assert.deepEqual(groupDataFiles(fileNames), {
      maps: ["MAP02.DAT", "MAP10.DAT"],
      palettes: ["HPAL01.DAT", "HPAL02.DAT"],
      games: ["GAME01.DAT", "GAME10.DAT"],
    });
  });
});
