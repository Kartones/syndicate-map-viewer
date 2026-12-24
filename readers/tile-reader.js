import { parseTiles } from "../parsers/tile-parser.js";
import { readDataFile } from "./data-file.js";

const TILES_FILE_NAME = "HBLK01.DAT";

export const readTiles = () => parseTiles(readDataFile(TILES_FILE_NAME));
