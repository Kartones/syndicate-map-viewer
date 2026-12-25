import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { DATA_FOLDER } from "../constants.js";
import { parseSpriteAnims, parseSpriteFrames } from "../parsers/ani-parser.js";
import { parseTileTypes } from "../parsers/col-parser.js";
import { mapFileName, parseGame } from "../parsers/game-parser.js";
import { parseMap } from "../parsers/map-parser.js";
import { decompressRnc } from "../parsers/rnc-decompressor.js";

/*
  Readers of the game files for the tests that measure the 60 level files. A test skips when the files are missing.
*/
const DATA_PATH = join(import.meta.dirname, "..", DATA_FOLDER);
const GAME_FILE_PATTERN = /^GAME\d+\.DAT$/;
const NEEDED_FILES = ["COL01.DAT", "HSTA-0.ANI", "HFRA-0.ANI"];

export const GAME_FILE_COUNT = 60;

export const readDataFile = (name) => decompressRnc(new Uint8Array(readFileSync(join(DATA_PATH, name))));

const hasNeededFiles = () => NEEDED_FILES.every((name) => existsSync(join(DATA_PATH, name)));

export const listGameFiles = () => (hasNeededFiles() ? readdirSync(DATA_PATH).filter((name) => GAME_FILE_PATTERN.test(name)).sort() : []);

export const readAnimation = () => ({
  anims: parseSpriteAnims(readDataFile("HSTA-0.ANI")),
  frames: parseSpriteFrames(readDataFile("HFRA-0.ANI")),
});

export const readTileTypes = () => parseTileTypes(readDataFile("COL01.DAT"));

const mapsByName = new Map();

const readMap = (name) => {
  if (!mapsByName.has(name)) {
    mapsByName.set(name, parseMap(readDataFile(name)));
  }

  return mapsByName.get(name);
};

/*
  Each level file as { name, bytes, game, map }: the bytes, the parsed entities and the map of the level
*/
export const readLevels = () =>
  listGameFiles().map((name) => {
    const bytes = readDataFile(name);
    const game = parseGame(bytes);

    return { name, bytes, game, map: readMap(mapFileName(game.mapNumber)) };
  });
