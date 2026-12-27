import { NUM_COLORS_INGAME } from "../constants.js";
import { parsePalette } from "../parsers/palette-parser.js";
import { readDataFile } from "./data-file.js";

const NUM_COLORS_FULL = 256;

export const readPalette = (filename) =>
  parsePalette(readDataFile(filename), NUM_COLORS_INGAME);

export const readFullPalette = (filename) =>
  parsePalette(readDataFile(filename), NUM_COLORS_FULL);
