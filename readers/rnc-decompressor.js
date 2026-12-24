import { readFileSync } from "fs";
import { join } from "path";

import { DATA_FOLDER } from "../constants.js";
import { decompressRnc } from "../parsers/rnc-decompressor.js";

export {
  computeCrc,
  isRncEncoded,
  decompressRnc,
} from "../parsers/rnc-decompressor.js";

export const readRncFile = (filename) => {
  const buf = readFileSync(join(DATA_FOLDER, filename));
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  return decompressRnc(data);
};
