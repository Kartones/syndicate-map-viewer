import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  getContentType,
  groupDataFiles,
  isEditedGameFileName,
  resolveEditedFileName,
  resolveRequestPath,
} from "./static-paths.js";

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

  it("rejects the test files of the allow-listed folders, and the test support folder", () => {
    const testPaths = [
      "/web/view-state.test.js",
      "/web/editor/history.test.js",
      "/parsers/map-parser.test.js",
      "/entities/sprite.test.js",
      "/web/x.TEST.JS",
      "/test-support/game-level.js",
    ];

    testPaths.forEach((urlPath) => {
      assert.equal(resolveRequestPath(urlPath), null, urlPath);
    });
    assert.equal(resolveRequestPath("/web/editor/history.js"), "web/editor/history.js");
    assert.equal(resolveRequestPath("/web/latest.js"), "web/latest.js");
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
      editedMaps: [],
      editedGames: [],
    });
  });

  it("lists the edited maps, sorted, and no other file of the edited folder", () => {
    const editedFileNames = ["MAP10.DAT", ".MAP02.DAT.123.tmp", "MAP02.DAT", "GAME01.DAT", "MAP02.DAT.bak", "notes.txt"];

    assert.deepEqual(groupDataFiles([], editedFileNames).editedMaps, ["MAP02.DAT", "MAP10.DAT"]);
  });

  it("lists the edited levels, sorted, and no other file of the edited folder", () => {
    const editedFileNames = ["GAME10.DAT", "MAP02.DAT", "GAME02.DAT", "GAME1.DAT", "GAME02.DAT.bak", ".GAME03.DAT.1.tmp"];

    assert.deepEqual(groupDataFiles([], editedFileNames).editedGames, ["GAME02.DAT", "GAME10.DAT"]);
  });
});

describe("resolveEditedFileName", () => {
  it("returns the file name after the prefix for a map name with two digits", () => {
    assert.equal(resolveEditedFileName("/api/edited/MAP01.DAT", "/api/edited/"), "MAP01.DAT");
    assert.equal(resolveEditedFileName("/edited/MAP94.DAT", "/edited/"), "MAP94.DAT");
  });

  it("returns the file name for a level name with two digits", () => {
    assert.equal(resolveEditedFileName("/api/edited/GAME01.DAT", "/api/edited/"), "GAME01.DAT");
    assert.equal(resolveEditedFileName("/edited/GAME99.DAT", "/edited/"), "GAME99.DAT");
  });

  it("rejects a path that does not start with the prefix", () => {
    assert.equal(resolveEditedFileName("/edited/MAP01.DAT", "/api/edited/"), null);
    assert.equal(resolveEditedFileName("/api/editedMAP01.DAT", "/api/edited/"), null);
    assert.equal(resolveEditedFileName("/xxx/edited/MAP01.DAT", "/api/edited/"), null);
    assert.equal(resolveEditedFileName("/data/MAP01.DAT", "/edited/"), null);
  });

  it("rejects each name that is not exactly a map or level file name", () => {
    const names = [
      "",
      "MAP1.DAT",
      "MAP001.DAT",
      "MAPXX.DAT",
      "map01.dat",
      "MAP01.DAT.bak",
      "MAP01.DAT/",
      "MAP01.DAT%0A",
      "%20MAP01.DAT",
      "GAME1.DAT",
      "GAME001.DAT",
      "game01.dat",
      "GAME01.DAT.bak",
      "XGAME01.DAT",
      "GAMEMAP01.DAT",
      "HBLK01.DAT",
      "COL01.DAT",
      ".MAP01.DAT",
      "MAP01",
    ];

    names.forEach((name) => {
      assert.equal(resolveEditedFileName(`/api/edited/${name}`, "/api/edited/"), null, name);
    });
  });

  it("rejects path separators and traversal, plain or encoded", () => {
    const names = [
      "../MAP01.DAT",
      "../data/MAP01.DAT",
      "sub/MAP01.DAT",
      "..%2FMAP01.DAT",
      "%2e%2e%2fdata%2fMAP01.DAT",
      "..%5CMAP01.DAT",
      "sub%2FMAP01.DAT",
      "/MAP01.DAT",
      "%2FMAP01.DAT",
      "MAP01.DAT%00",
    ];

    names.forEach((name) => {
      assert.equal(resolveEditedFileName(`/api/edited/${name}`, "/api/edited/"), null, name);
    });
  });

  it("decodes the name exactly once", () => {
    assert.equal(resolveEditedFileName("/api/edited/MAP%301.DAT", "/api/edited/"), "MAP01.DAT");
    assert.equal(resolveEditedFileName("/api/edited/MAP%25301.DAT", "/api/edited/"), null);
  });

  it("rejects malformed percent encoding", () => {
    assert.equal(resolveEditedFileName("/api/edited/MAP01.DAT%E0%A4%A", "/api/edited/"), null);
  });
});

describe("isEditedGameFileName", () => {
  it("is true only for a level file name with two digits", () => {
    const names = ["GAME01.DAT", "GAME99.DAT", "MAP01.DAT", "GAME1.DAT", "GAME01.DAT.bak", "XGAME01.DAT"];

    assert.deepEqual(names.map(isEditedGameFileName), [true, true, false, false, false, false]);
  });
});
