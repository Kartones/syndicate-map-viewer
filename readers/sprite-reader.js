import { parseSpriteTab } from "../parsers/sprite-parser.js";
import { readDataFile } from "./data-file.js";

export { parseSpriteTab, isRleEncoded } from "../parsers/sprite-parser.js";

export const readSpriteDat = (datFilename) => readDataFile(datFilename);

export const readSpriteTab = (tabFilename) => parseSpriteTab(readDataFile(tabFilename));

export const readSpriteFiles = (datFilename, tabFilename) => {
  const datContents = readSpriteDat(datFilename);
  const tabEntries = readSpriteTab(tabFilename);
  return { datContents, tabEntries };
};
