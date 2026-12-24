import { parseSpriteElements, parseSpriteFrames } from "../parsers/ani-parser.js";
import { parseSpriteTab } from "../parsers/sprite-parser.js";
import {
  SPRITE_DAT_FILE_NAME,
  SPRITE_ELEMENTS_FILE_NAME,
  SPRITE_FRAMES_FILE_NAME,
  SPRITE_TAB_FILE_NAME,
} from "./constants.js";
import { fetchDataFile } from "./data-loader.js";
import { createLoadOnce } from "./load-once.js";

const fetchSpriteData = async () => {
  const [datContents, tabBytes, framesBytes, elementsBytes] = await Promise.all(
    [SPRITE_DAT_FILE_NAME, SPRITE_TAB_FILE_NAME, SPRITE_FRAMES_FILE_NAME, SPRITE_ELEMENTS_FILE_NAME].map(fetchDataFile)
  );

  return {
    datContents,
    tabEntries: parseSpriteTab(tabBytes),
    frames: parseSpriteFrames(framesBytes),
    elements: parseSpriteElements(elementsBytes),
  };
};

/*
  The sprite files are loaded once, at the first level that needs them. A failed load is tried again next time.
*/
export const loadSpriteData = createLoadOnce(fetchSpriteData);
