import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { listWalkableTiles } from "./walkable-tiles.js";

// The type of the tiles 0 to 2: None, Ground, Wall
const TILE_TYPES = [0, 5, 10];
// x = 2, y = 3, z = 2: a ground column, a wall with a floor on its top, an empty column and a room
const MAP = new TileMap(2, 3, 2, [[1, 0, 0], [2, 2, 1], [0, 0, 0], [1, 0, 1]]);

describe("listWalkableTiles", () => {
  it("lists the tile of each level where a pedestrian can stand, with its column", () => {
    assert.deepEqual(listWalkableTiles(MAP, TILE_TYPES, 2), [
      { x: 0, y: 0, z: 0, tileNumber: 1 },
      { x: 1, y: 2, z: 0, tileNumber: 1 },
      { x: 1, y: 0, z: 1, tileNumber: 1 },
      { x: 1, y: 2, z: 1, tileNumber: 1 },
    ]);
  });

  it("leaves out the tiles above the level slice, and a tile under a hidden tile is not a floor", () => {
    assert.deepEqual(listWalkableTiles(MAP, TILE_TYPES, 1), [
      { x: 0, y: 0, z: 0, tileNumber: 1 },
      { x: 1, y: 0, z: 1, tileNumber: 1 },
    ]);
  });
});
