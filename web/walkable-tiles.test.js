import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { createFloorWorld } from "../parsers/game-floor.js";
import { listFloorTiles } from "./walkable-tiles.js";

// The type of the tiles 0 to 5: none, train floor, wall, none, ground, road
const TILE_TYPES = [0, 16, 10, 0, 5, 8];
// x = 2, y = 3, z = 2: a ground column, a wall with a road on its top, a train floor and a room
const MAP = new TileMap(2, 3, 2, [[4, 3, 3], [2, 2, 5], [1, 3, 3], [4, 3, 4]]);
const TRAIN = { kind: "vehicle", subtype: 9, tileI: 100, tileJ: 300, tileK: 128 };

describe("listFloorTiles", () => {
  it("lists the floors and the roads of each level by the floor function of the game, with their column", () => {
    assert.deepEqual(listFloorTiles(createFloorWorld(MAP, TILE_TYPES, []), 2), {
      floors: [
        { x: 0, y: 0, z: 0, tileNumber: 4 },
        { x: 1, y: 0, z: 1, tileNumber: 4 },
        { x: 1, y: 2, z: 1, tileNumber: 4 },
      ],
      roads: [{ x: 1, y: 2, z: 0, tileNumber: 5 }],
    });
  });

  it("leaves out the tiles above the level slice, and a tile under a hidden tile is not a floor", () => {
    assert.deepEqual(listFloorTiles(createFloorWorld(MAP, TILE_TYPES, []), 1), {
      floors: [
        { x: 0, y: 0, z: 0, tileNumber: 4 },
        { x: 1, y: 0, z: 1, tileNumber: 4 },
      ],
      roads: [],
    });
  });

  it("lists a train floor only when a train of the level is on the tile", () => {
    const { floors } = listFloorTiles(createFloorWorld(MAP, TILE_TYPES, [TRAIN]), 0);

    assert.deepEqual(floors, [
      { x: 0, y: 0, z: 0, tileNumber: 4 },
      { x: 0, y: 0, z: 1, tileNumber: 1 },
      { x: 1, y: 0, z: 1, tileNumber: 4 },
    ]);
  });

  it("does not count a wreck of a train, a car or a pedestrian as a train", () => {
    const others = [{ ...TRAIN, subtype: 12 }, { ...TRAIN, subtype: 13 }, { ...TRAIN, kind: "pedestrian", subtype: 9 }];

    assert.equal(listFloorTiles(createFloorWorld(MAP, TILE_TYPES, others), 0).floors.length, 2);
  });
});
