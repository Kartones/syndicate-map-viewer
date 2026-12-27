import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { levelNumberOf, paletteForLevel, planLevelPalette } from "./level-palette.js";

const PALETTES = ["HPAL01.DAT", "HPAL02.DAT", "HPAL03.DAT", "HPAL04.DAT", "HPAL05.DAT"];

describe("paletteForLevel", () => {
  it("gives the palette number (level number modulo 5) + 1 for the levels of the campaign", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 10, 49].map(paletteForLevel),
      ["HPAL02.DAT", "HPAL03.DAT", "HPAL04.DAT", "HPAL05.DAT", "HPAL01.DAT", "HPAL02.DAT", "HPAL01.DAT", "HPAL05.DAT"]
    );
  });

  it("gives no palette for level 50: the game asks for a file that does not exist and keeps the palette of before", () => {
    assert.equal(paletteForLevel(50), null);
  });

  it("gives HPAL01.DAT for the multiplayer levels 90 to 99, like the multiplayer mode of the game", () => {
    assert.deepEqual([90, 91, 94, 99].map(paletteForLevel), ["HPAL01.DAT", "HPAL01.DAT", "HPAL01.DAT", "HPAL01.DAT"]);
  });

  it("gives no palette for a number that the table of the game does not hold", () => {
    assert.deepEqual([51, 89, 100, -1, 1.5, NaN].map(paletteForLevel), [null, null, null, null, null, null]);
  });
});

describe("levelNumberOf", () => {
  it("reads the number of a level file and of its edited copy", () => {
    assert.deepEqual(["GAME01.DAT", "edited/GAME05.DAT", "GAME50.DAT", "GAME93.DAT"].map(levelNumberOf), [1, 5, 50, 93]);
  });

  it("is null without a level and for a name that is not a level file", () => {
    assert.deepEqual([null, "MAP01.DAT", "GAME1.DAT.bak"].map(levelNumberOf), [null, null, null]);
  });
});

describe("planLevelPalette", () => {
  it("selects the palette of the level when the file is in the list", () => {
    assert.deepEqual(planLevelPalette("GAME01.DAT", PALETTES, "HPAL04.DAT"), { palette: "HPAL02.DAT", notice: "" });
    assert.deepEqual(planLevelPalette("edited/GAME05.DAT", PALETTES, "HPAL04.DAT"), { palette: "HPAL01.DAT", notice: "" });
  });

  it("keeps the palette without a level", () => {
    assert.deepEqual(planLevelPalette(null, PALETTES, "HPAL04.DAT"), { palette: "HPAL04.DAT", notice: "" });
  });

  it("keeps the palette when the new source is the same level, such as its edited copy", () => {
    assert.deepEqual(planLevelPalette("edited/GAME01.DAT", PALETTES, "HPAL04.DAT", "GAME01.DAT"), { palette: "HPAL04.DAT", notice: "" });
    assert.deepEqual(planLevelPalette("GAME05.DAT", PALETTES, "HPAL04.DAT", "GAME01.DAT"), { palette: "HPAL01.DAT", notice: "" });
  });

  it("keeps the palette for level 50 and says so", () => {
    assert.deepEqual(planLevelPalette("GAME50.DAT", PALETTES, "HPAL04.DAT"), {
      palette: "HPAL04.DAT",
      notice: "The game has no palette file for GAME50.DAT and keeps the palette of the level before. The palette stays HPAL04.DAT.",
    });
  });

  it("keeps the palette for a level number with no rule, and does not name a rule of the game", () => {
    const noticeOf = (level) => planLevelPalette(level, PALETTES, "HPAL04.DAT");

    assert.deepEqual(noticeOf("GAME51.DAT"), {
      palette: "HPAL04.DAT",
      notice: "The game has no palette rule for the level number of GAME51.DAT. The palette stays HPAL04.DAT.",
    });
    assert.equal(noticeOf("GAME100.DAT").notice, "The game has no palette rule for the level number of GAME100.DAT. The palette stays HPAL04.DAT.");
  });

  it("keeps the palette when the file of the level palette is not in the list, and says so", () => {
    assert.deepEqual(planLevelPalette("GAME01.DAT", ["HPAL01.DAT", "HPAL04.DAT"], "HPAL04.DAT"), {
      palette: "HPAL04.DAT",
      notice: "The game uses HPAL02.DAT for GAME01.DAT, which is not in the data folder. The palette stays HPAL04.DAT.",
    });
  });
});
