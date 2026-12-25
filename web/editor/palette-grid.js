import { NUM_TILES, TILE_HEIGHT, TILE_WIDTH } from "../../constants.js";

const PALETTE_COLUMNS = 8;
const PALETTE_SCALE = 0.5;
const CELL_WIDTH = TILE_WIDTH * PALETTE_SCALE;
const CELL_HEIGHT = TILE_HEIGHT * PALETTE_SCALE;
const PALETTE_ROWS = NUM_TILES / PALETTE_COLUMNS;

export const PALETTE_GRID_SIZE = Object.freeze({
  width: PALETTE_COLUMNS * CELL_WIDTH,
  height: PALETTE_ROWS * CELL_HEIGHT,
});

export const paletteCellRect = (tileNumber) => ({
  x: (tileNumber % PALETTE_COLUMNS) * CELL_WIDTH,
  y: Math.floor(tileNumber / PALETTE_COLUMNS) * CELL_HEIGHT,
  width: CELL_WIDTH,
  height: CELL_HEIGHT,
});

export const paletteTileAt = (x, y) => {
  const isInside = x >= 0 && x < PALETTE_GRID_SIZE.width && y >= 0 && y < PALETTE_GRID_SIZE.height;

  return isInside ? Math.floor(y / CELL_HEIGHT) * PALETTE_COLUMNS + Math.floor(x / CELL_WIDTH) : null;
};
