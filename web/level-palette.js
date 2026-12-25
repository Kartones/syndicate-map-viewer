import { parseSource } from "./file-source.js";

/*
  The palette that the game uses for a level (see doc/level-file-research.md). The palette is not in the level file:
  the game program reads the palette number from a table of 50 bytes that holds 1, 2, 3, 4, 5 ten times.
  For level 50 the game reads the byte after the table and asks for hpal00.dat, which does not exist: the load
  fails and the palette of the level before stays. In the multiplayer mode, which uses the levels 90 to 99, the
  game uses palette 1 for each level.
*/
const PALETTE_COUNT = 5;
const TABLE_LEVELS = 50;
const LEVEL_AFTER_TABLE = 50;
const FIRST_MULTIPLAYER_LEVEL = 90;
const LAST_MULTIPLAYER_LEVEL = 99;
const MULTIPLAYER_PALETTE = 1;
const NUMBER_DIGITS = 2;
const LEVEL_FILE_PATTERN = /^GAME(\d+)\.DAT$/;
const NO_NOTICE = "";

const paletteFileName = (number) => `HPAL${String(number).padStart(NUMBER_DIGITS, "0")}.DAT`;

const isMultiplayerLevel = (levelNumber) => levelNumber >= FIRST_MULTIPLAYER_LEVEL && levelNumber <= LAST_MULTIPLAYER_LEVEL;

const isInTable = (levelNumber) => Number.isInteger(levelNumber) && levelNumber >= 0 && levelNumber < TABLE_LEVELS;

/*
  The file name of the palette of a level number, or null when the game has no palette file for it
*/
export const paletteForLevel = (levelNumber) => {
  if (isMultiplayerLevel(levelNumber)) {
    return paletteFileName(MULTIPLAYER_PALETTE);
  }

  return isInTable(levelNumber) ? paletteFileName((levelNumber % PALETTE_COUNT) + 1) : null;
};

/*
  The number of a level source (see file-source.js), or null without a level
*/
export const levelNumberOf = (levelSource) => {
  const match = levelSource === null ? null : LEVEL_FILE_PATTERN.exec(parseSource(levelSource).name);

  return match === null ? null : Number(match[1]);
};

const describeNoPalette = (levelNumber, name) =>
  levelNumber === LEVEL_AFTER_TABLE
    ? `The game has no palette file for ${name} and keeps the palette of the level before.`
    : `The game has no palette rule for the level number of ${name}.`;

const keep = (current, reason) => ({ palette: current, notice: `${reason} The palette stays ${current}.` });

/*
  The palette to select after the user selected a level: { palette, notice }. palettes is the list of the palette
  files and current is the selected one, which stays without a level and when the level has no palette file or
  its file is not in the list. notice then gives the reason. previousSource is the level that the page showed before, or
  null: the palette also stays when the new source is that same level, for example its edited copy.
*/
export const planLevelPalette = (levelSource, palettes, current, previousSource = null) => {
  const levelNumber = levelNumberOf(levelSource);

  if (levelNumber === null || levelNumber === levelNumberOf(previousSource)) {
    return { palette: current, notice: NO_NOTICE };
  }

  const { name } = parseSource(levelSource);
  const palette = paletteForLevel(levelNumber);

  if (palette === null) {
    return keep(current, describeNoPalette(levelNumber, name));
  }

  return palettes.includes(palette)
    ? { palette, notice: NO_NOTICE }
    : keep(current, `The game uses ${palette} for ${name}, which is not in the data folder.`);
};
