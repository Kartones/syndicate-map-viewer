import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "../entities/map.js";
import { REASON_HIDDEN_FLAG, REASON_HIDING_TILE, findHiddenReason, isInHidingTile } from "./game-drawing.js";

// 2 columns, 2 rows and 3 levels. The column (1, 0) holds the tiles 5, 4 and 3 from level 0.
const MAP = new Map(2, 3, 2, [[5, 3, 3], [5, 4, 3], [5, 3, 3], [4, 4, 4]]);
const at = (column, row, tileK, flags = 4) => ({ tileI: column * 256 + 77, tileJ: row * 256 + 200, tileK, flags });

describe("isInHidingTile", () => {
  it("is true for a position whose tile is the tile 4", () => {
    assert.deepEqual([128, 200, 255].map((tileK) => isInHidingTile(MAP, at(1, 0, tileK))), [true, true, true]);
  });

  it("is false in the level below and in the level above that tile, and in a different column", () => {
    assert.deepEqual([isInHidingTile(MAP, at(1, 0, 127)), isInHidingTile(MAP, at(1, 0, 256)), isInHidingTile(MAP, at(0, 0, 128))], [false, false, false]);
  });

  it("is false outside the map and above its highest level", () => {
    assert.deepEqual([isInHidingTile(MAP, at(2, 1, 0)), isInHidingTile(MAP, at(1, 2, 0)), isInHidingTile(MAP, at(1, 1, 384)), isInHidingTile(MAP, at(1, 1, 65408))], [false, false, false, false]);
  });
});

describe("findHiddenReason", () => {
  it("is null for an entity that the game draws", () => {
    assert.deepEqual([4, 6, 12].map((flags) => findHiddenReason(MAP, at(0, 0, 128, flags))), [null, null, null]);
  });

  it("names the tile 4 for an entity in such a tile", () => {
    assert.equal(findHiddenReason(MAP, at(1, 1, 0)), "the game does not draw it: it is in a tile 4");
    assert.equal(findHiddenReason(MAP, at(1, 1, 0)), REASON_HIDING_TILE);
  });

  it("names the flag for a driver (5), a hidden window (7) and a passenger (13), also in a tile 4", () => {
    assert.deepEqual([5, 7, 13].map((flags) => findHiddenReason(MAP, at(0, 0, 128, flags))), Array(3).fill("the game does not draw it: bit 1 of its flags (byte 10) is set"));
    assert.equal(findHiddenReason(MAP, at(1, 1, 0, 5)), REASON_HIDDEN_FLAG);
  });
});
