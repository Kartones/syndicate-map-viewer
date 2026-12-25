import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { DATA_FOLDER } from "../constants.js";
import { parseTileTypes } from "./col-parser.js";
import { checkLevel } from "./game-checks.js";
import { mapFileName, parseGame } from "./game-parser.js";
import { parseMap } from "./map-parser.js";
import { decompressRnc } from "./rnc-decompressor.js";

const DATA_PATH = join(import.meta.dirname, "..", DATA_FOLDER);
const GAME_FILE_PATTERN = /^GAME\d+\.DAT$/;
const TILE_TYPES_FILE = "COL01.DAT";

const readData = (name) => decompressRnc(new Uint8Array(readFileSync(join(DATA_PATH, name))));

const listGameFiles = () =>
  existsSync(join(DATA_PATH, TILE_TYPES_FILE)) ? readdirSync(DATA_PATH).filter((name) => GAME_FILE_PATTERN.test(name)).sort() : [];

// The findings of the original file of a level, as { category: count }
const countFindings = (name, tileTypes) => {
  const bytes = readData(name);
  const map = parseMap(readData(mapFileName(parseGame(bytes).mapNumber)));
  const { findings } = checkLevel(bytes, { map, tileTypes, loaded: bytes });

  return Object.fromEntries([...Map.groupBy(findings, ({ category }) => category)].map(([category, group]) => [category, group.length]));
};

const gameFiles = listGameFiles();
const skip = gameFiles.length !== 60 && "the data folder does not hold the 60 GAMExx.DAT files and COL01.DAT";

describe("the check report of the 60 level files of the game", { skip }, () => {
  const tileTypes = skip ? null : parseTileTypes(readData(TILE_TYPES_FILE));
  const counts = skip ? {} : Object.fromEntries(gameFiles.map((name) => [name, countFindings(name, tileTypes)]));
  const totalOf = (category) => Object.values(counts).reduce((sum, count) => sum + (count[category] ?? 0), 0);
  const filesWith = (category) => Object.keys(counts).filter((name) => counts[name][category] !== undefined);

  it("has no new broken link and no pedestrian with more than 6 weapons in an original file", () => {
    assert.deepEqual([totalOf("links-new"), totalOf("weapon-count")], [0, 0]);
  });

  it("has each agent in the slots 0 to 63, and agents in the slots 0 to 7, in each original file", () => {
    assert.deepEqual([totalOf("agent-slot"), totalOf("player-slots")], [0, 0]);
  });

  it("names the 10 files with broken links in the original file", () => {
    assert.deepEqual(filesWith("links-loaded"), [
      "GAME03.DAT", "GAME04.DAT", "GAME05.DAT", "GAME06.DAT", "GAME10.DAT",
      "GAME11.DAT", "GAME12.DAT", "GAME30.DAT", "GAME93.DAT", "GAME95.DAT",
    ]);
  });

  it("finds 140 pedestrians that do not stand on a floor by the floor function of the game, in 25 files", () => {
    assert.deepEqual([totalOf("not-walkable"), filesWith("not-walkable").length], [140, 25]);
  });

  it("finds 140 pedestrians that are more than 8 tiles from the first point of their script, in 30 files", () => {
    assert.deepEqual([totalOf("far-script"), filesWith("far-script").length], [140, 30]);
    assert.equal(counts["GAME31.DAT"]["far-script"], 16);
  });

  it("finds 16 entities on the border of the map, in 5 files, and one line about the entities in a tile 4 in 53 files", () => {
    assert.deepEqual([totalOf("border"), filesWith("border").length, totalOf("hidden-tile")], [16, 5, 53]);
  });

  it("finds 101 entities above the top level, in 3 files", () => {
    assert.deepEqual(filesWith("outside-map").map((name) => `${name} ${counts[name]["outside-map"]}`), ["GAME03.DAT 3", "GAME06.DAT 4", "GAME49.DAT 94"]);
  });

  it("finds the 3 carried weapons that are not at the position of their owner", () => {
    assert.deepEqual(filesWith("weapon-place").map((name) => `${name} ${counts[name]["weapon-place"]}`), ["GAME11.DAT 1", "GAME35.DAT 2"]);
  });

  it("finds the full pedestrian array of GAME50 and the objective of GAME94 that names a slot that is not in use", () => {
    assert.deepEqual(filesWith("slots-full"), ["GAME50.DAT"]);
    assert.deepEqual(filesWith("objective-target"), ["GAME94.DAT"]);
  });

  it("has these lines for the setup, the task records, the objectives, the scripts and the seats of the original files", () => {
    const table = ["setup-no-agent", "setup-agent-slots", "tasks-new", "tasks-loaded", "task-order", "task-target", "objective-none", "objective-protect",
      "objective-target", "objective-order", "objective-handler", "script-new", "script-loaded", "script-mission", "script-ignored", "script-step",
      "script-status", "seat-chain", "seat-place", "seat-state"].map((category) => `${category}: ${totalOf(category)} lines in ${filesWith(category).length} files`);

    assert.deepEqual(table, [
      "setup-no-agent: 2 lines in 1 files",
      "setup-agent-slots: 5 lines in 2 files",
      "tasks-new: 0 lines in 0 files",
      "tasks-loaded: 1 lines in 1 files",
      "task-order: 2 lines in 2 files",
      "task-target: 0 lines in 0 files",
      "objective-none: 4 lines in 4 files",
      "objective-protect: 1 lines in 1 files",
      "objective-target: 1 lines in 1 files",
      "objective-order: 0 lines in 0 files",
      "objective-handler: 0 lines in 0 files",
      "script-new: 0 lines in 0 files",
      "script-loaded: 37 lines in 37 files",
      "script-mission: 10 lines in 9 files",
      "script-ignored: 4 lines in 1 files",
      "script-step: 0 lines in 0 files",
      "script-status: 0 lines in 0 files",
      "seat-chain: 0 lines in 0 files",
      "seat-place: 0 lines in 0 files",
      "seat-state: 0 lines in 0 files",
    ]);
    assert.deepEqual(
      [filesWith("setup-no-agent"), filesWith("setup-agent-slots"), filesWith("tasks-loaded"), filesWith("objective-target"), filesWith("objective-protect"), filesWith("script-ignored")],
      [["GAME21.DAT"], ["GAME05.DAT", "GAME11.DAT"], ["GAME18.DAT"], ["GAME94.DAT"], ["GAME95.DAT"], ["GAME15.DAT"]]
    );
  });
});
