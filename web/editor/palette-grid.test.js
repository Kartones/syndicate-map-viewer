import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { PALETTE_GRID_SIZE, paletteCellRect, paletteTileAt } from "./palette-grid.js";

describe("palette grid", () => {
  it("has 8 columns of half size tiles for the 256 tiles", () => {
    assert.deepEqual(PALETTE_GRID_SIZE, { width: 256, height: 768 });
  });

  it("places a tile in its cell, row after row", () => {
    assert.deepEqual(paletteCellRect(0), { x: 0, y: 0, width: 32, height: 24 });
    assert.deepEqual(paletteCellRect(9), { x: 32, y: 24, width: 32, height: 24 });
    assert.deepEqual(paletteCellRect(255), { x: 224, y: 744, width: 32, height: 24 });
  });

  it("finds the tile of a point", () => {
    assert.equal(paletteTileAt(0, 0), 0);
    assert.equal(paletteTileAt(33, 25), 9);
    assert.equal(paletteTileAt(63.9, 47.9), 9);
    assert.equal(paletteTileAt(64, 24), 10);
    assert.equal(paletteTileAt(255, 767), 255);
  });

  it("finds no tile outside the grid", () => {
    assert.equal(paletteTileAt(256, 0), null);
    assert.equal(paletteTileAt(0, 768), null);
    assert.equal(paletteTileAt(-1, 5), null);
    assert.equal(paletteTileAt(5, -1), null);
  });
});
