import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { filterEntities, formatLevelSlice, isPositionShown, splitByGameDrawing, stepMaxLevel } from "./display-options.js";

const MAP = { ySize: 12 };
const ENTITIES = [
  { kind: "pedestrian", index: 0, tileK: 0 },
  { kind: "pedestrian", index: 1, tileK: 383 },
  { kind: "vehicle", index: 0, tileK: 384 },
  { kind: "object", index: 0, tileK: 128 },
  { kind: "weapon", index: 0, tileK: 256 },
  { kind: "object", index: 1, tileK: 3968 },
];
const describeEntity = ({ kind, index }) => `${kind} ${index}`;
const filter = (maxLevel, hiddenKinds) =>
  filterEntities(ENTITIES, { maxLevel, hiddenKinds: new Set(hiddenKinds) }, MAP).map(describeEntity);

describe("isPositionShown", () => {
  it("is true for a position at or below the highest shown level", () => {
    assert.equal(isPositionShown({ tileK: 383 }, 2, MAP), true);
    assert.equal(isPositionShown({ tileK: 384 }, 2, MAP), false);
  });

  it("puts a position above the levels of the map on the highest level", () => {
    assert.equal(isPositionShown({ tileK: 3968 }, 11, MAP), true);
    assert.equal(isPositionShown({ tileK: 3968 }, 10, MAP), false);
  });
});

describe("filterEntities", () => {
  it("keeps each entity when all the levels and all the kinds are shown, also above the levels of the map", () => {
    assert.equal(filter(11, []).length, 6);
  });

  it("drops the entities whose level (tileK / 128, rounded down) is above the highest shown level", () => {
    assert.deepEqual(filter(2, []), ["pedestrian 0", "pedestrian 1", "object 0", "weapon 0"]);
    assert.deepEqual(filter(0, []), ["pedestrian 0"]);
  });

  it("drops the hidden kinds", () => {
    assert.deepEqual(filter(11, ["pedestrian", "object"]), ["vehicle 0", "weapon 0"]);
    assert.deepEqual(filter(2, ["vehicle"]), ["pedestrian 0", "pedestrian 1", "object 0", "weapon 0"]);
  });
});

describe("stepMaxLevel", () => {
  it("moves one level and stays between level 0 and the highest level of the map", () => {
    assert.equal(stepMaxLevel(5, -1, MAP), 4);
    assert.equal(stepMaxLevel(5, 1, MAP), 6);
    assert.equal(stepMaxLevel(0, -1, MAP), 0);
    assert.equal(stepMaxLevel(11, 1, MAP), 11);
  });
});

describe("formatLevelSlice", () => {
  it("names the shown levels", () => {
    assert.equal(formatLevelSlice(11, MAP), "Levels 0..11 (all)");
    assert.equal(formatLevelSlice(3, MAP), "Levels 0..3");
  });
});

describe("splitByGameDrawing", () => {
  // 2 columns, 1 row and 2 levels. The column 1 holds a tile 4 at level 1.
  const map = new TileMap(2, 2, 1, [[5, 3], [5, 4]]);
  const walker = { kind: "pedestrian", index: 0, tileI: 100, tileJ: 100, tileK: 128, flags: 4 };
  const inside = { kind: "pedestrian", index: 1, tileI: 300, tileJ: 100, tileK: 128, flags: 4 };
  const driver = { kind: "pedestrian", index: 2, tileI: 100, tileJ: 100, tileK: 128, flags: 5 };
  const window37 = { kind: "object", index: 3, tileI: 100, tileJ: 100, tileK: 128, flags: 7 };

  it("separates the entities that the game draws from the ones in a tile 4 and the ones with the flag", () => {
    assert.deepEqual(splitByGameDrawing([walker, inside, driver, window37], map), { drawn: [walker], hidden: [inside, driver, window37] });
  });

  it("follows the map: an entity is drawn again when its tile is no longer a tile 4", () => {
    const open = new TileMap(2, 2, 1, [[5, 3], [5, 3]]);

    assert.deepEqual(splitByGameDrawing([walker, inside], open), { drawn: [walker, inside], hidden: [] });
  });
});
