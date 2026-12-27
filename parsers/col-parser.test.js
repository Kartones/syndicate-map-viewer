import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parseTileTypes, tileTypeName } from "./col-parser.js";

describe("parseTileTypes", () => {
  it("returns one type for each of the 256 tiles, in tile order", () => {
    const bytes = new Uint8Array(256);
    bytes[0] = 5;
    bytes[1] = 10;
    bytes[255] = 16;

    const types = parseTileTypes(bytes);

    assert.equal(types.length, 256);
    assert.deepEqual([types[0], types[1], types[2], types[255]], [5, 10, 0, 16]);
  });

  it("rejects a file that does not have 256 bytes", () => {
    assert.throws(() => parseTileTypes(new Uint8Array(255)), /256/);
  });
});

describe("tileTypeName", () => {
  it("names the types of libsyndicate", () => {
    assert.deepEqual(
      [0, 1, 4, 5, 9, 10, 13, 15].map(tileTypeName),
      ["None", "SlopeSN", "SlopeWE", "Ground", "RoadSideNS", "Wall", "Roof", "RoadMark"]
    );
  });

  it("shows the number of a type that has no name", () => {
    assert.equal(tileTypeName(16), "Unknown (16)");
  });
});
