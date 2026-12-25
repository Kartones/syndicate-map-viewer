import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { walkableLevels } from "./walkable.js";

// The type of the tiles 0 to 5: None, Ground, Wall, HandrailLight, the type 16 with no name, Roof
const TILE_TYPES = [0, 5, 10, 12, 16, 13];

describe("walkableLevels", () => {
  it("names the level of a ground tile with an empty tile above it", () => {
    assert.deepEqual(walkableLevels([1, 0, 0], TILE_TYPES), [0]);
  });

  it("names only the upper tile of two solid tiles", () => {
    assert.deepEqual(walkableLevels([1, 1, 0], TILE_TYPES), [1]);
  });

  it("accepts a handrail or a tile of type 16 above, and neither is a floor", () => {
    assert.deepEqual(walkableLevels([1, 3, 0], TILE_TYPES), [0]);
    assert.deepEqual(walkableLevels([1, 4, 0], TILE_TYPES), [0]);
    assert.deepEqual(walkableLevels([0, 3, 4], TILE_TYPES), []);
  });

  it("names the top level of a column that is solid to the top", () => {
    assert.deepEqual(walkableLevels([2, 2, 2], TILE_TYPES), [2]);
  });

  it("names each floor of a building with rooms", () => {
    assert.deepEqual(walkableLevels([1, 0, 5, 0, 5], TILE_TYPES), [0, 2, 4]);
  });

  it("names no level of an empty column", () => {
    assert.deepEqual(walkableLevels([0, 0, 0], TILE_TYPES), []);
  });
});
