import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "./map.js";
import { clampRect, copyBlock, eraseRect, fillRect, listBlockTiles, rectBetween, stampBlock } from "./map-block.js";

// x = 3, y = 2, z = 2. The column (x, z) holds the tiles 10 * (x + 3 * z) + level + 10.
const buildMap = () =>
  new Map(3, 2, 2, [
    [10, 11], [20, 21], [30, 31],
    [40, 41], [50, 51], [60, 61],
  ]);

describe("rectBetween", () => {
  it("is the rectangle of columns between two corners, in each order", () => {
    assert.deepEqual(rectBetween({ x: 2, z: 0 }, { x: 1, z: 1 }), { minX: 1, maxX: 2, minZ: 0, maxZ: 1 });
    assert.deepEqual(rectBetween({ x: 0, z: 1 }, { x: 0, z: 1 }), { minX: 0, maxX: 0, minZ: 1, maxZ: 1 });
  });
});

describe("clampRect", () => {
  it("keeps the part of the rectangle that is inside the map", () => {
    assert.deepEqual(clampRect({ minX: -4, maxX: 1, minZ: 1, maxZ: 9 }, buildMap()), { minX: 0, maxX: 1, minZ: 1, maxZ: 1 });
  });
});

describe("fillRect", () => {
  it("writes the tile at one level of each column of the rectangle and of no other column", () => {
    const filled = fillRect(buildMap(), { minX: 1, maxX: 2, minZ: 0, maxZ: 1 }, 1, 99);

    assert.deepEqual(filled.tilesData, [
      [10, 11], [20, 99], [30, 99],
      [40, 41], [50, 99], [60, 99],
    ]);
  });

  it("does not change the map that came in, and shares the columns that it did not change", () => {
    const map = buildMap();
    const filled = fillRect(map, { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, 0, 99);

    assert.deepEqual(map.tilesData[0], [10, 11]);
    assert.deepEqual(filled.tilesData[0], [99, 11]);
    assert.equal(filled.tilesData[4], map.tilesData[4]);
  });

  it("returns the same map when each tile is the fill tile already", () => {
    const map = buildMap();

    assert.equal(fillRect(map, { minX: 1, maxX: 1, minZ: 1, maxZ: 1 }, 1, 51), map);
  });
});

describe("copyBlock", () => {
  it("copies the whole stack of each column of the rectangle, row after row", () => {
    assert.deepEqual(copyBlock(buildMap(), { minX: 1, maxX: 2, minZ: 0, maxZ: 1 }), {
      xSize: 2,
      zSize: 2,
      stacks: [[20, 21], [30, 31], [50, 51], [60, 61]],
    });
  });
});

describe("stampBlock", () => {
  const BLOCK = { xSize: 2, zSize: 2, stacks: [[1, 2], [3, 4], [5, 6], [7, 8]] };

  it("replaces the stacks with the top left column of the block at the origin", () => {
    assert.deepEqual(stampBlock(buildMap(), BLOCK, { x: 0, z: 0 }).tilesData, [
      [1, 2], [3, 4], [30, 31],
      [5, 6], [7, 8], [60, 61],
    ]);
  });

  it("drops the part of the block that is outside the map", () => {
    assert.deepEqual(stampBlock(buildMap(), BLOCK, { x: 2, z: 1 }).tilesData, [
      [10, 11], [20, 21], [30, 31],
      [40, 41], [50, 51], [1, 2],
    ]);
    assert.deepEqual(stampBlock(buildMap(), BLOCK, { x: -1, z: -1 }).tilesData[0], [7, 8]);
  });

  it("returns the same map when the block is fully outside or changes nothing", () => {
    const map = buildMap();

    assert.equal(stampBlock(map, BLOCK, { x: 3, z: 0 }), map);
    assert.equal(stampBlock(map, copyBlock(map, { minX: 0, maxX: 1, minZ: 0, maxZ: 0 }), { x: 0, z: 0 }), map);
  });

  it("copies a building: a stamp of a copied block gives the same stacks at the new place", () => {
    const map = buildMap();
    const stamped = stampBlock(map, copyBlock(map, { minX: 0, maxX: 0, minZ: 0, maxZ: 1 }), { x: 2, z: 0 });

    assert.deepEqual(stamped.tilesData, [
      [10, 11], [20, 21], [10, 11],
      [40, 41], [50, 51], [40, 41],
    ]);
  });
});

describe("listBlockTiles", () => {
  const BLOCK = { xSize: 2, zSize: 1, stacks: [[1, 0, 3], [0, 5, 6]] };
  const MAP_SIZE = { xSize: 3, zSize: 2 };

  it("lists the tiles of the block at its place, without the empty tiles and the tiles above the highest level", () => {
    assert.deepEqual(listBlockTiles(BLOCK, { x: 1, z: 1 }, MAP_SIZE, new Set([0]), 1), [
      { x: 1, y: 0, z: 1, tileNumber: 1 },
      { x: 2, y: 1, z: 1, tileNumber: 5 },
    ]);
  });

  it("drops the columns that are outside the map", () => {
    assert.deepEqual(listBlockTiles(BLOCK, { x: 2, z: 0 }, MAP_SIZE, new Set([0]), 2), [
      { x: 2, y: 0, z: 0, tileNumber: 1 },
      { x: 2, y: 2, z: 0, tileNumber: 3 },
    ]);
  });
});

describe("eraseRect", () => {
  // x = 3, y = 3, z = 1. The first column has open air above its level 1, the second a solid tile, the third is open air already.
  const map = new Map(3, 3, 1, [[7, 8, 3], [7, 8, 9], [7, 3, 3]]);

  it("writes the erase tile of each column at the level: open air under open air, and no floor under a solid tile", () => {
    const erased = eraseRect(map, { minX: 0, maxX: 2, minZ: 0, maxZ: 0 }, 1, 0, 3);

    assert.deepEqual(erased.tilesData, [[7, 3, 3], [7, 0, 9], [7, 3, 3]]);
    assert.equal(erased.tilesData[2], map.tilesData[2]);
  });

  it("writes no floor at level 0", () => {
    assert.deepEqual(eraseRect(map, { minX: 0, maxX: 2, minZ: 0, maxZ: 0 }, 0, 0, 3).tilesData, [[0, 8, 3], [0, 8, 9], [0, 3, 3]]);
  });
});

describe("the level and the tile number of fillRect and eraseRect", () => {
  const RECT = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };

  it("must be a level of the map", () => {
    [-1, 2, 0.5, undefined].forEach((level) => {
      assert.throws(() => fillRect(buildMap(), RECT, level, 9), /Expected a level below 2/, String(level));
      assert.throws(() => eraseRect(buildMap(), RECT, level, 0, 3), /Expected a level below 2/, String(level));
    });
  });

  it("must be a tile number from 0 to 255", () => {
    [-1, 256, 999, 1.5].forEach((tileNumber) => {
      assert.throws(() => fillRect(buildMap(), RECT, 1, tileNumber), /Expected a tile number below 256/, String(tileNumber));
      assert.throws(() => eraseRect(buildMap(), RECT, 1, tileNumber, tileNumber), /Expected a tile number below 256/, String(tileNumber));
    });
    assert.equal(fillRect(buildMap(), RECT, 1, 255).tilesData[0][1], 255);
  });
});
