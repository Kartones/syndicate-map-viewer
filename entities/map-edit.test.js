import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "./map.js";
import { getTile, setTile } from "./map-edit.js";

// x = 2, y = 3, z = 2
const buildMap = () =>
  new Map(2, 3, 2, [
    [10, 11, 12],
    [20, 21, 22],
    [30, 31, 32],
    [40, 41, 42],
  ]);

describe("getTile", () => {
  it("reads the column x + z * xSize at the level y", () => {
    assert.equal(getTile(buildMap(), { x: 1, y: 2, z: 0 }), 22);
    assert.equal(getTile(buildMap(), { x: 0, y: 1, z: 1 }), 31);
  });
});

describe("setTile", () => {
  it("returns a new map with only that tile changed and keeps the sizes", () => {
    const edited = setTile(buildMap(), { x: 1, y: 0, z: 1 }, 99);

    assert.deepEqual([edited.xSize, edited.ySize, edited.zSize], [2, 3, 2]);
    assert.deepEqual(edited.tilesData, [
      [10, 11, 12],
      [20, 21, 22],
      [30, 31, 32],
      [99, 41, 42],
    ]);
  });

  it("does not change the map it receives", () => {
    const map = buildMap();

    setTile(map, { x: 0, y: 2, z: 0 }, 99);

    assert.deepEqual(map.tilesData[0], [10, 11, 12]);
  });

  it("does not change a second column that uses the same stack array", () => {
    const sharedStack = [1, 2];
    const map = new Map(2, 2, 1, [sharedStack, sharedStack]);

    const edited = setTile(map, { x: 0, y: 1, z: 0 }, 9);

    assert.deepEqual(edited.tilesData, [[1, 9], [1, 2]]);
    assert.deepEqual(sharedStack, [1, 2]);
  });

  it("returns the same map when the tile already has that number", () => {
    const map = buildMap();

    assert.equal(setTile(map, { x: 1, y: 1, z: 0 }, 21), map);
  });

  it("rejects a position outside the map and a tile number that is not a byte", () => {
    const map = buildMap();

    assert.throws(() => setTile(map, { x: 2, y: 0, z: 0 }, 1), /outside/);
    assert.throws(() => setTile(map, { x: 0, y: 3, z: 0 }, 1), /outside/);
    assert.throws(() => setTile(map, { x: 0, y: 0, z: -1 }, 1), /outside/);
    assert.throws(() => setTile(map, { x: 0, y: 0, z: 0 }, 256), /tile number/);
  });
});
