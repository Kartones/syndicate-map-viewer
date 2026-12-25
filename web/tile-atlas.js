import { writeColor } from "./atlas-pixels.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../constants.js";
import { ATLAS_COLUMNS, ATLAS_ROWS, BYTES_PER_TEXEL } from "./constants.js";

const ATLAS_WIDTH = ATLAS_COLUMNS * TILE_WIDTH;
const ATLAS_HEIGHT = ATLAS_ROWS * TILE_HEIGHT;

export const tileAtlasRect = (tileNumber) => [
  (tileNumber % ATLAS_COLUMNS) * TILE_WIDTH,
  Math.floor(tileNumber / ATLAS_COLUMNS) * TILE_HEIGHT,
  TILE_WIDTH,
  TILE_HEIGHT,
];

const writeTile = (data, tilePixels, tileNumber, palette) => {
  const [cellX, cellY] = tileAtlasRect(tileNumber);

  tilePixels.forEach((pixel, pixelIndex) => {
    if (pixel.transparent) {
      return;
    }

    const x = cellX + (pixelIndex % TILE_WIDTH);
    const y = cellY + Math.floor(pixelIndex / TILE_WIDTH);

    writeColor(data, y * ATLAS_WIDTH + x, palette[pixel.color]);
  });
};

/*
  RGBA atlas with the first texel row at the top. Transparent pixels stay as 0x00000000.
*/
export const buildTileAtlas = (tiles, palette) => {
  const data = new Uint8Array(ATLAS_WIDTH * ATLAS_HEIGHT * BYTES_PER_TEXEL);

  tiles.forEach((tilePixels, tileNumber) =>
    writeTile(data, tilePixels, tileNumber, palette)
  );

  return { data, width: ATLAS_WIDTH, height: ATLAS_HEIGHT };
};

const isEmptyTile = (tilePixels) => tilePixels.every((pixel) => pixel.transparent);

export const findEmptyTiles = (tiles) =>
  new Set(tiles.keys().filter((tileNumber) => isEmptyTile(tiles[tileNumber])));
