import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { DATA_FOLDER } from "../constants.js";
import { parseSpriteAnims, parseSpriteElements, parseSpriteFrames } from "../parsers/ani-parser.js";
import { parseGame } from "../parsers/game-parser.js";
import { decompressRnc } from "../parsers/rnc-decompressor.js";
import { parseSpriteTab } from "../parsers/sprite-parser.js";
import { composeEntityFrames, listPlacedEntities } from "./level-entities.js";
import { layoutSpriteAtlas } from "./sprite-atlas.js";

const DATA_PATH = join(import.meta.dirname, "..", DATA_FOLDER);
const GAME_FILE_PATTERN = /^GAME\d+\.DAT$/;
const SPRITE_FILES = ["HSPR-0.DAT", "HSPR-0.TAB", "HFRA-0.ANI", "HELE-0.ANI", "HSTA-0.ANI"];
// A texture of this size works on each graphics card that runs WebGL 2
const SAFE_TEXTURE_SIZE = 4096;

const readData = (name) => decompressRnc(new Uint8Array(readFileSync(join(DATA_PATH, name))));

const hasSpriteFiles = SPRITE_FILES.every((name) => existsSync(join(DATA_PATH, name)));
const gameFiles = hasSpriteFiles ? readdirSync(DATA_PATH).filter((name) => GAME_FILE_PATTERN.test(name)).sort() : [];
const skip = gameFiles.length !== 60 && "the data folder does not hold the 60 GAMExx.DAT files and the sprite files";

const readSpriteData = () => ({
  datContents: readData("HSPR-0.DAT"),
  tabEntries: parseSpriteTab(readData("HSPR-0.TAB")),
  frames: parseSpriteFrames(readData("HFRA-0.ANI")),
  elements: parseSpriteElements(readData("HELE-0.ANI")),
  anims: parseSpriteAnims(readData("HSTA-0.ANI")),
});

describe("the sprite atlas of the 60 level files, with the frames of the animations", { skip }, () => {
  const spriteData = skip ? null : readSpriteData();
  const layoutOf = (name) => layoutSpriteAtlas(composeEntityFrames(listPlacedEntities(parseGame(readData(name))), spriteData));
  const layouts = skip ? [] : gameFiles.map((name) => ({ name, ...layoutOf(name) }));

  it("is not larger than a safe texture for any level", () => {
    const tooLarge = layouts.filter(({ width, height }) => width > SAFE_TEXTURE_SIZE || height > SAFE_TEXTURE_SIZE);

    assert.deepEqual(tooLarge.map(({ name }) => name), []);
  });

  it("is largest for GAME04: 551 frames in 1024 x 1265 pixels, with the frames of each turn of a vehicle and an object", () => {
    const largest = layouts.toSorted((a, b) => b.height - a.height)[0];

    assert.deepEqual([largest.name, largest.rects.size, largest.width, largest.height], ["GAME04.DAT", 551, 1024, 1265]);
  });
});
