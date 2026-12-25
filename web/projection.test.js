import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  columnAtPlane,
  entityDepth,
  listTilesAtPixel,
  projectEntity,
  projectPosition,
  projectTile,
  tileDepth,
  toEntityOffset,
  toPixel,
  toTileImagePixel,
} from "./projection.js";

// The projection needs only the row count of the map
const MAP = { zSize: 2 };

describe("projectTile and tileDepth", () => {
  it("place the image of a tile by its top left corner, with y up, and give its depth key", () => {
    assert.deepEqual(projectTile(MAP, 0, 0, 0), [64, 0, 0]);
    assert.deepEqual(projectTile(MAP, 1, 1, 0), [96, 0, 2.5]);
    assert.deepEqual(projectTile(MAP, 1, 0, 1), [64, -32, 3]);
    assert.equal(tileDepth({ x: 1, y: 1, z: 0 }), 2.5);
  });
});

describe("projectEntity and entityDepth", () => {
  it("place the frame of an entity by its anchor and the origin of the frame", () => {
    const entity = { tileI: 256, tileJ: 256, tileK: 128 };
    const frame = { originX: -2, originY: -3 };

    assert.deepEqual(projectEntity(entity, frame, MAP), [94, -29, 4.75]);
    assert.equal(entityDepth({ tileI: 511, tileJ: 0, tileK: 127 }), 2.25);
  });
});

describe("projectPosition", () => {
  it("gives the anchor point of a position in entity units, in whole pixels with y up", () => {
    assert.deepEqual(projectPosition({ tileI: 256, tileJ: 256, tileK: 128 }, MAP), { x: 96, y: -32 });
    assert.deepEqual(projectPosition({ tileI: 12992, tileJ: 7744, tileK: 256 }, { zSize: 96 }), { x: 3760, y: -1280 });
    assert.deepEqual(projectPosition({ tileI: 3, tileJ: 0, tileK: 0 }, MAP), { x: 96, y: -16 });
  });
});

describe("toPixel", () => {
  it("gives the pixel of a point, with y down", () => {
    assert.deepEqual(toPixel({ x: 70.5, y: -40.5 }), { x: 70, y: 40 });
    assert.deepEqual(toPixel({ x: -0.5, y: 4.5 }), { x: -1, y: -5 });
  });
});

describe("listTilesAtPixel", () => {
  it("gives the tile of each of the 3 rows whose image can hold the pixel, on one level", () => {
    // Pixel (70, 40) on level 0: the images of the tiles (1, 1), (0, 1) and (0, 0) can hold it
    assert.deepEqual(listTilesAtPixel(MAP, { x: 70, y: 40 }, 0), [
      { x: 1, y: 0, z: 1 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 0 },
    ]);
  });

  it("moves one row for each level", () => {
    assert.deepEqual(listTilesAtPixel(MAP, { x: 70, y: 40 }, 1).map(({ x, z }) => [x, z]), [[1, 2], [1, 1], [0, 1]]);
  });
});

describe("toTileImagePixel", () => {
  it("gives the column and the row inside the image of a tile", () => {
    assert.deepEqual(toTileImagePixel(MAP, { x: 1, y: 0, z: 1 }, { x: 70, y: 40 }), { column: 6, row: 8 });
    assert.deepEqual(toTileImagePixel(MAP, { x: 0, y: 1, z: 0 }, { x: 64, y: -16 }), { column: 0, row: 0 });
  });
});

describe("toEntityOffset", () => {
  it("turns one tile step on the screen (32 right, 16 down) into 256 units of tileI", () => {
    assert.deepEqual(toEntityOffset({ x: 32, y: -16 }), { tileI: 256, tileJ: 0 });
  });

  it("turns 32 left, 16 down into 256 units of tileJ", () => {
    assert.deepEqual(toEntityOffset({ x: -32, y: -16 }), { tileI: 0, tileJ: 256 });
  });

  it("turns a move to the right into more tileI and less tileJ, and a move up into less of both", () => {
    assert.deepEqual(toEntityOffset({ x: 8, y: 0 }), { tileI: 32, tileJ: -32 });
    assert.deepEqual(toEntityOffset({ x: 0, y: 16 }), { tileI: -128, tileJ: -128 });
  });

  it("gives whole units", () => {
    assert.deepEqual(toEntityOffset({ x: 0.3, y: 0 }), { tileI: 1, tileJ: -1 });
    assert.deepEqual(toEntityOffset({ x: 0, y: 0 }), { tileI: 0, tileJ: 0 });
  });
});


describe("columnAtPlane", () => {
  it("names the column whose top face at that level holds the point", () => {
    assert.deepEqual(columnAtPlane(MAP, { x: 96.5, y: -16.5 }, 0), { x: 0, z: 0 });
    assert.deepEqual(columnAtPlane(MAP, { x: 120.5, y: -16.5 }, 0), { x: 0, z: 0 });
    assert.deepEqual(columnAtPlane(MAP, { x: 130.5, y: -17.5 }, 0), { x: 1, z: 0 });
    assert.deepEqual(columnAtPlane(MAP, { x: 62.5, y: -17.5 }, 0), { x: 0, z: 1 });
  });

  it("moves 2 columns to the front for each 2 levels of the plane, at the same point", () => {
    assert.deepEqual(columnAtPlane(MAP, { x: 96.5, y: -40.5 }, 0), { x: 1, z: 1 });
    assert.deepEqual(columnAtPlane(MAP, { x: 96.5, y: -40.5 }, 2), { x: 2, z: 2 });
  });

  it("gives a column outside the map for a point outside it", () => {
    assert.deepEqual(columnAtPlane(MAP, { x: 96.5, y: 40.5 }, 0), { x: -2, z: -2 });
  });
});
