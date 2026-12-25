import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readLevels } from "../test-support/game-files.js";
import { listChangedPositions, readUint16 } from "../test-support/game-level.js";
import { validateLevelLinks } from "./game-links.js";
import {
  addObjective,
  checkObjectiveFindings,
  checkRetarget,
  checkSetObjectivePosition,
  moveObjective,
  parseObjectives,
  removeObjective,
  setObjectivePosition,
  setObjectiveTarget,
  setObjectiveType,
} from "./game-objectives.js";

const hasGameFiles = listGameFiles().length === GAME_FILE_COUNT;
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

// A type that names the same kind of entity, so that a change of the type keeps the link
const SAME_KIND_TYPE = { 1: 2, 2: 3, 3: 1, 5: 5, 10: 11, 11: 10, 14: 15, 15: 14, 16: 16 };

const countBy = (values) => Object.fromEntries([...Map.groupBy(values, (value) => value)].map(([value, group]) => [value, group.length]).sort());

const isZero = (bytes, from, to) => bytes.subarray(from, to).every((byte) => byte === 0);

describe("the objectives of the 60 level files", { skip: !hasGameFiles }, () => {
  const levels = hasGameFiles ? readLevels() : [];
  const all = levels.flatMap(({ name, bytes }) => parseObjectives(bytes).map((objective) => ({ ...objective, name, bytes })));

  it("has 110 objectives, where each type names one kind of entity or none", () => {
    const kinds = countBy(all.map(({ type, target }) => `${type} ${target?.kind ?? "none"}`));

    assert.equal(all.length, 110);
    assert.deepEqual(kinds, {
      "1 pedestrian": 25,
      "10 none": 1,
      "11 none": 12,
      "14 vehicle": 8,
      "15 vehicle": 3,
      "16 none": 30,
      "2 pedestrian": 22,
      "3 pedestrian": 5,
      "5 weapon": 4,
    });
  });

  it("has a position only for type 16, and for 2 of the 5 objectives of type 3, which hold old bytes", () => {
    const withPosition = countBy(all.filter(({ position }) => position !== null).map(({ type }) => type));

    assert.deepEqual(withPosition, { 3: 2, 16: 30 });
  });

  it("puts each position of type 16 at a whole level, with no fixed place in the tile, inside the map", () => {
    const places = all.filter(({ type }) => type === 16).map(({ position }) => position);

    assert.deepEqual(places.filter(({ tileK }) => tileK % 128 !== 0), []);
    assert.equal(new Set(places.map(({ tileI }) => tileI % 256)).size, 22);
    assert.equal(new Set(places.map(({ tileJ }) => tileJ % 256)).size, 25);
    assert.deepEqual(countBy(places.map(({ tileK }) => tileK / 128)), { 1: 1, 2: 20, 3: 1, 5: 2, 6: 1, 7: 1, 9: 2, 11: 2 });
    assert.equal(places.filter(({ tileI, tileJ, tileK }) => tileI < 128 * 256 && tileJ < 96 * 256 && tileK < 12 * 128).length, 30);
  });

  it("has one objective of type 16 at most in a file, and it is the last one", () => {
    const withPlace = levels.map(({ bytes }) => parseObjectives(bytes).map(({ type }) => type)).filter((types) => types.includes(16));

    assert.equal(withPlace.length, 30);
    assert.deepEqual(withPlace.filter((types) => types.indexOf(16) !== types.length - 1), []);
  });

  it("has no hole in a list: each entry after the end has the type 0, and only GAME25 and GAME90 hold old bytes there", () => {
    const stale = levels.flatMap(({ name, bytes }) => {
      const count = parseObjectives(bytes).length;
      const after = Array.from({ length: 8 - count }, (_, position) => count + position);

      assert.deepEqual(after.filter((index) => readUint16(bytes, 113970 + 14 * index + 4) !== 0), [], name);

      return after.filter((index) => !isZero(bytes, 113970 + 14 * index, 113984 + 14 * index)).map((index) => `${name} ${index}`);
    });

    assert.deepEqual(stale, ["GAME25.DAT 1", "GAME25.DAT 2", "GAME90.DAT 0"]);
  });

  it("reports the facts of the game code: 4 levels with no objective, GAME94 and GAME95", () => {
    const findings = levels.flatMap(({ name, bytes }) => checkObjectiveFindings(bytes, bytes).map((entry) => `${name} ${entry.severity} ${entry.category}`));

    assert.deepEqual(findings, [
      "GAME90.DAT info objective-none",
      "GAME91.DAT info objective-none",
      "GAME94.DAT warning objective-target",
      "GAME95.DAT warning objective-protect",
      "GAME98.DAT info objective-none",
      "GAME99.DAT info objective-none",
    ]);
  });

  it("names a slot that is not in use in GAME94, and has a protect objective with no script step of type 11 in GAME95", () => {
    const textsOf = (file) => checkObjectiveFindings(levels.find(({ name }) => name === file).bytes, new Uint8Array(116010)).map(({ text }) => text);

    assert.deepEqual(textsOf("GAME94.DAT"), ["objective 1 names pedestrian 158, a slot that is not in use. From the game code, this objective never completes"]);
    assert.deepEqual(textsOf("GAME95.DAT"), [
      "objective 1 (protect a pedestrian) never completes by itself, and no script of a pedestrian has a step of type 11, which makes the mission succeed",
    ]);
    assert.deepEqual([...new Set(all.filter(({ type }) => type === 3).map(({ name }) => name))], ["GAME25.DAT", "GAME30.DAT", "GAME40.DAT", "GAME44.DAT", "GAME95.DAT"]);
  });

  it("adds an objective to each file and removes it: the bytes come back, but for the old bytes of GAME25 and GAME90", () => {
    const different = levels.filter(({ name, bytes }) => {
      const count = parseObjectives(bytes).length;
      const added = addObjective(bytes, 11);
      const removed = removeObjective(added, count);

      assert.equal(parseObjectives(added).length, count + 1, name);
      assert.deepEqual(listChangedPositions(bytes, added).filter((position) => position < 113970 + 14 * count || position >= 113984 + 14 * count), [], name);
      assert.deepEqual(parseObjectives(removed), parseObjectives(bytes), name);
      assert.equal(validateLevelLinks(added).length, validateLevelLinks(bytes).length, name);

      return listChangedPositions(bytes, removed).length !== 0;
    });

    assert.deepEqual(different.map(({ name }) => name), ["GAME25.DAT", "GAME90.DAT"]);
  });

  it("removes each objective and keeps the others in their order, with 0 in the entry that was the last one", () => {
    all.forEach(({ name, bytes, index }) => {
      const before = parseObjectives(bytes);
      const after = parseObjectives(removeObjective(bytes, index));
      const strip = ({ index: _, ...rest }) => rest;

      assert.deepEqual(after.map(strip), before.filter((objective) => objective.index !== index).map(strip), name);
      assert.ok(isZero(removeObjective(bytes, index), 113970 + 14 * (before.length - 1), 113970 + 14 * before.length), name);
    });
  });

  it("moves each objective down and up again, and changes its type to one of the same kind and back: the bytes come back", () => {
    all.forEach(({ name, bytes, index, type }) => {
      const isLast = index === parseObjectives(bytes).length - 1;
      const retyped = setObjectiveType(bytes, index, SAME_KIND_TYPE[type]);

      assert.deepEqual(setObjectiveType(retyped, index, type), bytes, name);
      assert.ok(listChangedPositions(bytes, retyped).length <= 1, name);

      if (!isLast) {
        assert.deepEqual(moveObjective(moveObjective(bytes, index, 1), index + 1, -1), bytes, name);
      }
    });
  });

  it("moves each place of type 16 and puts it back, and gives each unused target of GAME94 a pedestrian in use", () => {
    all.filter(({ type }) => type === 16).forEach(({ name, bytes, index, position }) => {
      const moved = setObjectivePosition(bytes, index, { tileI: 384, tileJ: 640, tileK: 128 });

      assert.equal(checkSetObjectivePosition(bytes, index, position, MAP_SIZE), null, name);
      assert.ok(listChangedPositions(bytes, moved).every((place) => place >= 113970 + 14 * index + 8 && place < 113984 + 14 * index), name);
      assert.deepEqual(setObjectivePosition(moved, index, position), bytes, name);
    });

    const { bytes } = levels.find(({ name }) => name === "GAME94.DAT");
    const squadAgent = { kind: "pedestrian", index: 0 };

    assert.equal(checkRetarget(bytes, 0, squadAgent), null);
    assert.deepEqual(checkObjectiveFindings(setObjectiveTarget(bytes, 0, squadAgent), bytes), []);
  });
});
