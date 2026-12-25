import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createSceneLoader } from "./scene-loader.js";

const GAME_FILE_SIZE = 113970;
const MAP_NUMBER_POSITION = 113960;
const FIRST_PEDESTRIAN_POSITION = 32776;
const MAP_NAMES = ["MAP01.DAT", "MAP07.DAT"];
const UNUSED = {};

// 1x1x1 map with the given tile number
const buildMapBytes = (tileNumber) => new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 4, 0, 0, 0, tileNumber]);

// A level on the given map with one pedestrian that shows frame 1
const buildGameBytes = (mapNumber) => {
  const bytes = new Uint8Array(GAME_FILE_SIZE);
  bytes[MAP_NUMBER_POSITION] = mapNumber;
  bytes[FIRST_PEDESTRIAN_POSITION + 24] = 1;
  bytes[FIRST_PEDESTRIAN_POSITION + 16] = 1;

  return bytes;
};

// Animation 0 starts at frame 1
const SPRITE_DATA = {
  anims: [1],
  frames: [UNUSED, { first: 1, width: 8, height: 1, flags: 0, next: 0 }],
  elements: [UNUSED, { spriteTabIndex: 0, xOffset: 0, yOffset: 0, flipped: false, next: 0 }],
  tabEntries: [{ offset: 0, width: 8, height: 1 }],
  datContents: new Uint8Array([0, 0xff, 0, 0, 0]),
};

const FILES = {
  "MAP01.DAT": buildMapBytes(11),
  "MAP07.DAT": buildMapBytes(77),
  "GAME05.DAT": buildGameBytes(7),
  "GAME09.DAT": buildGameBytes(33),
};

// The edited copy of GAME05 has its pedestrian in slot 1
const buildEditedGameBytes = () => {
  const bytes = new Uint8Array(GAME_FILE_SIZE);
  bytes[MAP_NUMBER_POSITION] = 7;
  bytes[FIRST_PEDESTRIAN_POSITION + 92 + 24] = 1;
  bytes[FIRST_PEDESTRIAN_POSITION + 92 + 16] = 1;

  return bytes;
};

const EDITED_FILES = {
  "MAP01.DAT": buildMapBytes(111),
  "MAP07.DAT": buildMapBytes(177),
  "GAME05.DAT": buildEditedGameBytes(),
};

const buildLoader = () => {
  const calls = { files: [], spriteLoads: 0 };
  const loadScene = createSceneLoader({
    fetchDataFile: async (name) => {
      calls.files.push(name);

      return FILES[name];
    },
    fetchEditedFile: async (name) => {
      calls.files.push(`edited/${name}`);

      return EDITED_FILES[name];
    },
    loadSpriteData: async () => {
      calls.spriteLoads++;

      return SPRITE_DATA;
    },
  });

  return { calls, loadScene };
};

describe("createSceneLoader", () => {
  it("loads the selected map with no entities and no sprite data when there is no level", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: null, map: "MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.mapName, "MAP01.DAT");
    assert.deepEqual(scene.map.tilesData, [[11]]);
    assert.deepEqual(scene.entities, []);
    assert.equal(scene.composedFrames.size, 0);
    assert.deepEqual(calls, { files: ["MAP01.DAT"], spriteLoads: 0 });
  });

  it("loads the map of the level, not the selected map", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "GAME05.DAT", map: "MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.mapName, "MAP07.DAT");
    assert.equal(scene.mapSource, "MAP07.DAT");
    assert.deepEqual(scene.map.tilesData, [[77]]);
    assert.deepEqual(calls.files, ["GAME05.DAT", "MAP07.DAT"]);
  });

  it("returns the placed entities of the level with their composed frames", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "GAME05.DAT", map: "MAP01.DAT" }, MAP_NAMES);

    assert.deepEqual(scene.entities.map(({ kind, currentFrame }) => [kind, currentFrame]), [["pedestrian", 1]]);
    assert.deepEqual([...scene.composedFrames.keys()], [1]);
    assert.equal(calls.spriteLoads, 1);
  });

  it("gives the animation tables of the sprite data to a level scene, and none to a map with no level", async () => {
    const { loadScene } = buildLoader();

    const levelScene = await loadScene({ level: "GAME05.DAT", map: "MAP01.DAT" }, MAP_NAMES);
    const tileScene = await loadScene({ level: null, map: "MAP01.DAT" }, MAP_NAMES);

    assert.deepEqual(levelScene.animation, { anims: [1], frames: SPRITE_DATA.frames });
    assert.equal(tileScene.animation, null);
  });

  it("rejects a level whose map is not in the file list, naming the level and the map", async () => {
    const { calls, loadScene } = buildLoader();

    await assert.rejects(
      loadScene({ level: "GAME09.DAT", map: "MAP01.DAT" }, MAP_NAMES),
      /GAME09\.DAT.*MAP33\.DAT/
    );
    assert.deepEqual(calls, { files: ["GAME09.DAT"], spriteLoads: 0 });
  });

  it("loads the edited copy of the selected map and names both the file and the source", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: null, map: "edited/MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.mapName, "MAP01.DAT");
    assert.equal(scene.mapSource, "edited/MAP01.DAT");
    assert.deepEqual(scene.map.tilesData, [[111]]);
    assert.deepEqual(calls.files, ["edited/MAP01.DAT"]);
  });

  it("loads the original map of a level when the selected map is a different map, edited or not", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "GAME05.DAT", map: "edited/MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.mapSource, "MAP07.DAT");
    assert.deepEqual(scene.map.tilesData, [[77]]);
    assert.deepEqual(calls.files, ["GAME05.DAT", "MAP07.DAT"]);
  });

  it("keeps the edited copy for a level when the selected map is the edited copy of the map of the level", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "GAME05.DAT", map: "edited/MAP07.DAT" }, MAP_NAMES);

    assert.equal(scene.mapName, "MAP07.DAT");
    assert.equal(scene.mapSource, "edited/MAP07.DAT");
    assert.deepEqual(scene.map.tilesData, [[177]]);
    assert.deepEqual(scene.entities.length, 1);
    assert.deepEqual(calls.files, ["GAME05.DAT", "edited/MAP07.DAT"]);
  });

  it("names the level file and its source, and gives the bytes of the level", async () => {
    const { loadScene } = buildLoader();

    const scene = await loadScene({ level: "GAME05.DAT", map: "MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.levelName, "GAME05.DAT");
    assert.equal(scene.levelSource, "GAME05.DAT");
    assert.equal(scene.level, FILES["GAME05.DAT"]);
  });

  it("has no level name and no level bytes without a level", async () => {
    const { loadScene } = buildLoader();

    const scene = await loadScene({ level: null, map: "MAP01.DAT" }, MAP_NAMES);

    assert.deepEqual([scene.levelName, scene.levelSource, scene.level], [null, null, null]);
  });

  it("loads the edited copy of a level, with the original of its map", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "edited/GAME05.DAT", map: "MAP01.DAT" }, MAP_NAMES);

    assert.equal(scene.levelName, "GAME05.DAT");
    assert.equal(scene.levelSource, "edited/GAME05.DAT");
    assert.deepEqual(scene.entities.map(({ kind, index }) => [kind, index]), [["pedestrian", 1]]);
    assert.equal(scene.mapSource, "MAP07.DAT");
    assert.deepEqual(calls.files, ["edited/GAME05.DAT", "MAP07.DAT"]);
  });

  it("loads the edited copy of a level with the edited copy of its map when that map is selected", async () => {
    const { calls, loadScene } = buildLoader();

    const scene = await loadScene({ level: "edited/GAME05.DAT", map: "edited/MAP07.DAT" }, MAP_NAMES);

    assert.deepEqual(scene.map.tilesData, [[177]]);
    assert.deepEqual(calls.files, ["edited/GAME05.DAT", "edited/MAP07.DAT"]);
  });
});
