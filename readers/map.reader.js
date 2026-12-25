import { parseMap } from "../parsers/map-parser.js";
import { readDataFile } from "./data-file.js";

export const readMap = (filename) => parseMap(readDataFile(filename));
