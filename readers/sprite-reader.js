import { readFileSync } from "fs";
import { join } from "path";

import { DATA_FOLDER } from "../constants.js";
import { parseSpriteTab } from "../parsers/sprite-parser.js";

export { parseSpriteTab, isRleEncoded } from "../parsers/sprite-parser.js";

export const readSpriteDat = (datFilename) => {
  const datBuffer = readFileSync(join(DATA_FOLDER, datFilename), null);
  return new Uint8Array(datBuffer.buffer, datBuffer.byteOffset, datBuffer.length);
};

export const readSpriteTab = (tabFilename) => {
  const tabBuffer = readFileSync(join(DATA_FOLDER, tabFilename), null);
  const tabContents = new Uint8Array(tabBuffer.buffer, tabBuffer.byteOffset, tabBuffer.length);
  return parseSpriteTab(tabContents);
};

export const readSpriteFiles = (datFilename, tabFilename) => {
  const datContents = readSpriteDat(datFilename);
  const tabEntries = readSpriteTab(tabFilename);
  return { datContents, tabEntries };
};
