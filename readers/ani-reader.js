import {
  parseSpriteAnims,
  parseSpriteFrames,
  parseSpriteElements,
} from "../parsers/ani-parser.js";
import { readRncFile } from "./rnc-decompressor.js";

export {
  parseSpriteAnims,
  parseSpriteFrames,
  parseSpriteElements,
} from "../parsers/ani-parser.js";

export const readSpriteAnims    = (filename) => parseSpriteAnims   (readRncFile(filename));
export const readSpriteFrames   = (filename) => parseSpriteFrames  (readRncFile(filename));
export const readSpriteElements = (filename) => parseSpriteElements(readRncFile(filename));
