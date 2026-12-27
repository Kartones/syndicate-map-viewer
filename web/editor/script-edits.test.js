import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, pedestrianAt, placeList, readUint16, vehicleAt } from "../../test-support/game-level.js";
import { giveScript, placeStandingPedestrian, readStepBytes } from "../../test-support/scripts.js";
import { SCRIPT_EDITS } from "./script-edits.js";

const PED = { kind: "pedestrian", index: 20 };
const OTHER = { kind: "pedestrian", index: 21 };
const MAP = { xSize: 128, ySize: 12, zSize: 96 };

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeStandingPedestrian(bytes, 20, 30, 40);
  placeStandingPedestrian(bytes, 21, 31, 40);
  placeList(bytes, 32, 40, [vehicleAt(3)], [2]);
  giveScript(bytes, 20, [
    { index: 5, type: 1, x: 60, z: 80, level: 2 },
    { index: 9, type: 5, link: 100 },
    { index: 6, type: 2 },
  ]);

  return bytes;
};

const run = (type, args, selection = PED, level = buildLevel()) => SCRIPT_EDITS[type].plan(level, args, { selection, map: MAP, animation: null, tileTypes: null });

describe("the edits of the script panel", () => {
  it("has a verb and a plan for each edit type", () => {
    assert.deepEqual(Object.keys(SCRIPT_EDITS), [
      "script-step-type",
      "script-step-position",
      "script-step-place",
      "script-step-target",
      "script-step-count",
      "script-step-add",
      "script-step-remove",
      "script-step-move",
      "script-create",
      "script-delete",
    ]);
    assert.deepEqual(Object.values(SCRIPT_EDITS).filter(({ verb, plan }) => typeof verb !== "string" || typeof plan !== "function"), []);
  });

  it("returns the level that came in with the reason of a refusal", () => {
    const level = buildLevel();
    const refused = run("script-step-move", { index: 5, direction: -1 }, PED, level);

    assert.equal(refused.level, level);
    assert.equal(refused.reason, "it is the first step");
  });

  it("changes the type from the text value of a selector", () => {
    const { level, reason } = run("script-step-type", { index: 9, stepType: "9" });

    assert.equal(reason, null);
    assert.deepEqual(readStepBytes(level, 9), [48, 0, 0, 0, 0, 0, 0, 9]);
    assert.equal(run("script-step-type", { index: 9, stepType: "12" }).reason, "the game code handles the step types 1 to 11");
  });

  it("moves a step to the half tile and the level of a position in entity units", () => {
    const { level, reason } = run("script-step-position", { index: 5, position: { tileI: 10 * 256 + 130, tileJ: 20 * 256 + 5, tileK: 3 * 128 } });

    assert.equal(reason, null);
    assert.deepEqual(readStepBytes(level, 5), [72, 0, 0, 0, 21, 40, 3, 1]);
    assert.equal(run("script-step-position", { index: 5, position: { tileI: 10, tileJ: 96 * 256, tileK: 0 } }).reason, "the position is outside the map");
  });

  it("keeps the level of the step for a typed position of two numbers", () => {
    const typed = run("script-step-place", { index: 5, text: "7, 8, 3" }).level;
    const { level, reason } = run("script-step-place", { index: 5, text: "9 4" }, PED, typed);

    assert.equal(reason, null);
    assert.deepEqual(readStepBytes(level, 5), [72, 0, 0, 0, 9, 4, 3, 1]);
  });

  it("reads a typed position as x, z, level in half tiles, and refuses a different text", () => {
    assert.deepEqual(readStepBytes(run("script-step-place", { index: 5, text: " 7, 8,3 " }).level, 5), [72, 0, 0, 0, 7, 8, 3, 1]);
    assert.deepEqual(readStepBytes(run("script-step-place", { index: 5, text: "7 8 3" }).level, 5), [72, 0, 0, 0, 7, 8, 3, 1]);
    assert.equal(run("script-step-place", { index: 5, text: "7" }).reason, "type two or three whole numbers: x, z, level");
    assert.equal(run("script-step-place", { index: 5, text: "7, 8, x" }).reason, "type two or three whole numbers: x, z, level");
    assert.equal(run("script-step-place", { index: 5, text: "7, 8, 13" }).reason, "the level must be a whole number from 0 to 12");
  });

  it("names a vehicle in a step of type 2 and a pedestrian in a step of type 6", () => {
    const withVehicle = run("script-step-target", { index: 6, target: "3" });
    const typed = run("script-step-type", { index: 6, stepType: 6 }).level;
    const withPedestrian = run("script-step-target", { index: 6, target: "21" }, PED, typed);

    assert.equal(readUint16(withVehicle.level, 97128 + 6 * 8 + 2), 56328 + 3 * 42 - 32774);
    assert.equal(readUint16(withPedestrian.level, 97128 + 6 * 8 + 2), 32776 + 21 * 92 - 32774);
    assert.equal(run("script-step-target", { index: 6, target: "4" }).reason, "the slot is not in use");
  });

  it("sets a count, adds a step, removes a step and moves a step", () => {
    assert.equal(readUint16(run("script-step-count", { index: 9, count: "300" }).level, 97128 + 9 * 8 + 2), 300);
    assert.equal(run("script-step-count", { index: 9, count: 501 }).reason, "the count must be a whole number from 1 to 500: the game ends a larger count at once");
    assert.deepEqual(readStepBytes(run("script-step-add", { after: 6, stepType: "9" }).level, 1), [0, 0, 0, 0, 0, 0, 0, 9]);
    assert.equal(readUint16(run("script-step-remove", { index: 9 }).level, 97128 + 5 * 8), 48);
    assert.deepEqual(readStepBytes(run("script-step-move", { index: 5, direction: 1 }).level, 5), [72, 0, 100, 0, 0, 0, 0, 5]);
  });

  it("creates and deletes the script of the selected pedestrian", () => {
    const created = run("script-create", { stepType: "9" }, OTHER);
    const deleted = run("script-delete", { endState: "wander" });

    assert.equal(created.reason, null);
    assert.equal(readUint16(created.level, pedestrianAt(21) + 40), 8);
    assert.equal(deleted.level[pedestrianAt(20) + 25], 29);
    assert.equal(run("script-create", { stepType: "9" }).reason, "it has a script already");
    assert.equal(run("script-delete", { endState: "standing" }, OTHER).reason, "it has no script");
    assert.equal(run("script-create", { stepType: 9 }, null).reason, "select a pedestrian first");
    assert.equal(run("script-delete", { endState: "standing" }, { kind: "vehicle", index: 3 }).reason, "select a pedestrian first");
  });
});
