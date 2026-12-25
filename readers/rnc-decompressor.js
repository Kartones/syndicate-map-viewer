import { decompressRnc } from "../parsers/rnc-decompressor.js";
import { readDataFile } from "./data-file.js";

export {
  computeCrc,
  isRncEncoded,
  decompressRnc,
} from "../parsers/rnc-decompressor.js";

export const readRncFile = (filename) => decompressRnc(readDataFile(filename));
