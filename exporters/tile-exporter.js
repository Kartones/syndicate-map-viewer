import { mkdirSync, readdirSync } from "fs";
import { join } from "path";

import { Jimp } from "jimp";

import {
  DATA_FOLDER,
  TILES_OUTPUT_FOLDER,
  TILE_WIDTH,
  TILE_HEIGHT,
} from "../constants.js";
import { readTiles } from "../readers/tile-reader.js";
import { readPalette } from "../readers/palette-reader.js";

const saveTile = async (filenameSuffix, tilePixels, palette) => {
  const image = new Jimp({
    width: TILE_WIDTH,
    height: TILE_HEIGHT,
    color: 0x00000000,
  });

  let x = 0;
  let y = 0;
  tilePixels.forEach((pixel) => {
    if (!pixel.transparent) {
      image.setPixelColor(palette[pixel.color], x, y);
    }
    x++;
    if (x === TILE_WIDTH) {
      x = 0;
      y++;
    }
  });

  await image.write(join(TILES_OUTPUT_FOLDER, `tile${filenameSuffix}.png`));
};

let palettes = readdirSync(DATA_FOLDER)
  .filter(
    (fileName) => fileName.startsWith("HPAL") && fileName.endsWith(".DAT")
  )
  .map((fileName) => readPalette(fileName));

const tiles = readTiles();

mkdirSync(TILES_OUTPUT_FOLDER, { recursive: true });

Promise.all(
  tiles.map(
    (tile, tileNum) =>
      new Promise(async (resolve) => {
        for (const [index, palette] of palettes.entries()) {
          await saveTile(`-${tileNum}-${index}`, tile, palette);
        }
        resolve();
      })
  )
);
