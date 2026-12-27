import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { NUM_TILES, TILE_HEIGHT, TILE_WIDTH } from "../constants.js";
import { Pixel } from "../entities/pixel.js";
import { buildTileAtlas, findEmptyTiles, tileAtlasRect } from "./tile-atlas.js";

const ATLAS_WIDTH = 1024;
const ATLAS_HEIGHT = 768;
const BYTES_PER_TEXEL = 4;
const TRANSPARENT_PIXEL = Pixel.fromIndex(0, true);

const PALETTE = [0x000000ff, 0x112233ff, 0xfc8004ff];

// All tiles transparent except the given { tileNumber, x, y, color } pixels
const buildTiles = (opaquePixels) => {
  const tiles = Array.from({ length: NUM_TILES }, () =>
    new Array(TILE_WIDTH * TILE_HEIGHT).fill(TRANSPARENT_PIXEL)
  );

  opaquePixels.forEach(({ tileNumber, x, y, color }) => {
    tiles[tileNumber][y * TILE_WIDTH + x] = Pixel.fromIndex(color, false);
  });

  return tiles;
};

const texelAt = (atlas, x, y) => {
  const start = (y * atlas.width + x) * BYTES_PER_TEXEL;

  return [...atlas.data.slice(start, start + BYTES_PER_TEXEL)];
};

describe("buildTileAtlas", () => {
  it("builds a 16x16 grid of 64x48 tiles as RGBA bytes", () => {
    const atlas = buildTileAtlas(buildTiles([]), PALETTE);

    assert.equal(atlas.width, ATLAS_WIDTH);
    assert.equal(atlas.height, ATLAS_HEIGHT);
    assert.ok(atlas.data instanceof Uint8Array);
    assert.equal(atlas.data.length, ATLAS_WIDTH * ATLAS_HEIGHT * BYTES_PER_TEXEL);
  });

  it("writes palette colors at the tile cell position, row-major from the top", () => {
    const tiles = buildTiles([
      { tileNumber: 0, x: 0, y: 0, color: 1 },
      { tileNumber: 17, x: 3, y: 2, color: 2 },
      { tileNumber: 255, x: 63, y: 47, color: 1 },
    ]);

    const atlas = buildTileAtlas(tiles, PALETTE);

    assert.deepEqual(texelAt(atlas, 0, 0), [0x11, 0x22, 0x33, 0xff]);
    assert.deepEqual(texelAt(atlas, 64 + 3, 48 + 2), [0xfc, 0x80, 0x04, 0xff]);
    assert.deepEqual(texelAt(atlas, 1023, 767), [0x11, 0x22, 0x33, 0xff]);
  });

  it("leaves transparent pixels as zero alpha, even when their color index is opaque black", () => {
    const tiles = buildTiles([{ tileNumber: 5, x: 10, y: 10, color: 0 }]);

    const atlas = buildTileAtlas(tiles, PALETTE);
    const opaqueTexels = atlas.data.filter((_, index) => index % BYTES_PER_TEXEL === 3 && atlas.data[index] !== 0);

    assert.equal(opaqueTexels.length, 1);
    assert.deepEqual(texelAt(atlas, 5 * 64 + 10, 10), [0, 0, 0, 0xff]);
    assert.deepEqual(texelAt(atlas, 5 * 64 + 11, 10), [0, 0, 0, 0]);
  });
});

describe("findEmptyTiles", () => {
  it("returns the numbers of the tiles without any opaque pixel", () => {
    const tiles = buildTiles([
      { tileNumber: 3, x: 0, y: 0, color: 0 },
      { tileNumber: 200, x: 63, y: 47, color: 2 },
    ]);

    const emptyTiles = findEmptyTiles(tiles);

    assert.equal(emptyTiles.size, NUM_TILES - 2);
    assert.equal(emptyTiles.has(3), false);
    assert.equal(emptyTiles.has(200), false);
    assert.equal(emptyTiles.has(0), true);
  });
});

describe("tileAtlasRect", () => {
  it("returns the atlas cell of a tile number as x, y, width, height", () => {
    assert.deepEqual(tileAtlasRect(0), [0, 0, 64, 48]);
    assert.deepEqual(tileAtlasRect(17), [64, 48, 64, 48]);
    assert.deepEqual(tileAtlasRect(255), [960, 720, 64, 48]);
  });
});
