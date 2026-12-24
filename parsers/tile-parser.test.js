import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  BYTES_PER_ROW,
  BYTES_PER_SUBTILE,
  NUM_SUBTILES,
  NUM_TILES,
  OFFSET_ARRAY_LAST_OFFSET,
  SUBTILE_HEIGHT,
  SUBTILE_WIDTH,
  TILE_HEIGHT,
  TILE_WIDTH,
} from "../constants.js";
import { parseTiles, parseTilesOffsetArray } from "./tile-parser.js";

const SUBTILES_PER_TILE = 6;
const SUBTILE_DATA_OFFSET = OFFSET_ARRAY_LAST_OFFSET + 4;

const writeDword = (bytes, position, value) => {
  bytes[position] = value & 0xff;
  bytes[position + 1] = (value >> 8) & 0xff;
  bytes[position + 2] = (value >> 16) & 0xff;
  bytes[position + 3] = (value >> 24) & 0xff;
};

// Tile 1 gets a single stored subtile (index 4: right column, middle row).
// Every pixel of it is transparent except row 2, pixel 9, which has color 0b0101.
const buildTilesBytes = () => {
  const bytes = new Uint8Array(SUBTILE_DATA_OFFSET + BYTES_PER_SUBTILE);
  writeDword(bytes, (SUBTILES_PER_TILE + 4) * 4, SUBTILE_DATA_OFFSET);

  for (let row = 0; row < BYTES_PER_SUBTILE / BYTES_PER_ROW; row++) {
    bytes.fill(0xff, SUBTILE_DATA_OFFSET + row * BYTES_PER_ROW, SUBTILE_DATA_OFFSET + row * BYTES_PER_ROW + 4);
  }

  const rowStart = SUBTILE_DATA_OFFSET + 2 * BYTES_PER_ROW;
  const pixelNineMask = 0b01000000;
  bytes[rowStart + 1] &= ~pixelNineMask;
  bytes[rowStart + 4 + 1] = pixelNineMask;
  bytes[rowStart + 12 + 1] = pixelNineMask;

  return bytes;
};

describe("parseTilesOffsetArray", () => {
  it("treats offsets below the end of the offset array as blank (0)", () => {
    const bytes = new Uint8Array(OFFSET_ARRAY_LAST_OFFSET);
    writeDword(bytes, 0, OFFSET_ARRAY_LAST_OFFSET - 1);
    writeDword(bytes, 4, OFFSET_ARRAY_LAST_OFFSET);
    writeDword(bytes, 8, 0x00012345);

    const offsets = parseTilesOffsetArray(bytes);

    assert.equal(offsets.length, NUM_SUBTILES);
    assert.deepEqual([...offsets.slice(0, 4)], [0, OFFSET_ARRAY_LAST_OFFSET, 0x00012345, 0]);
  });
});

describe("parseTiles", () => {
  it("returns 256 tiles of 64x48 pixels", () => {
    const tiles = parseTiles(buildTilesBytes());

    assert.equal(tiles.length, NUM_TILES);
    assert.ok(tiles.every((tile) => tile.length === TILE_WIDTH * TILE_HEIGHT));
  });

  it("renders blank subtiles as fully transparent pixels", () => {
    const tiles = parseTiles(buildTilesBytes());

    assert.ok(tiles[0].every((pixel) => pixel.transparent));
  });

  it("places a stored subtile pixel at its position inside the tile", () => {
    const tile = parseTiles(buildTilesBytes())[1];
    const opaqueIndexes = tile.flatMap((pixel, index) => (pixel.transparent ? [] : [index]));
    const expectedX = SUBTILE_WIDTH + 9;
    const expectedY = SUBTILE_HEIGHT + 2;

    assert.deepEqual(opaqueIndexes, [expectedY * TILE_WIDTH + expectedX]);
    assert.equal(tile[opaqueIndexes[0]].color, 0b0101);
  });
});
