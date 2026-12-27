import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildEmptyLevel,
  linkTo,
  listChangedPositions,
  pedestrianAt,
  placeAgents,
  placeList,
  readUint16,
  vehicleAt,
  writeScriptStep,
  writeUint16,
} from "../test-support/game-level.js";
import { fillUnusedEntries, giveScript, placeStandingPedestrian, readStepBytes, stepAt } from "../test-support/scripts.js";
import { validateLevelLinks } from "./game-links.js";
import {
  addStep,
  checkAddStep,
  checkCreateScript,
  checkDeleteScript,
  checkMoveStep,
  checkReleaseScript,
  checkRemoveStep,
  checkScriptFindings,
  checkStepCount,
  checkStepPosition,
  checkStepTarget,
  checkStepType,
  countFreeEntries,
  createScript,
  deleteScript,
  findFreeEntry,
  findIgnoredReason,
  findScriptFiller,
  findStepOwner,
  listScriptProblems,
  moveStep,
  releaseScript,
  removeStep,
  setStepCount,
  setStepPosition,
  setStepTarget,
  setStepType,
  validateScripts,
} from "./game-script-edit.js";

const PED = { kind: "pedestrian", index: 20 };
const OTHER = { kind: "pedestrian", index: 21 };
const VEHICLE = { kind: "vehicle", index: 3 };
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

// Pedestrian 20 at tile 30, 40 with a script of three steps in the entries 5, 9 and 6. Pedestrian 21 and vehicle 3 are near.
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeStandingPedestrian(bytes, 20, 30, 40);
  placeStandingPedestrian(bytes, 21, 31, 40);
  placeList(bytes, 32, 40, [vehicleAt(3)], [2]);
  bytes[vehicleAt(3) + 25] = 13;
  giveScript(bytes, 20, [
    { index: 5, type: 1, x: 60, z: 80, level: 2 },
    { index: 9, type: 5, link: 100 },
    { index: 6, type: 9 },
  ]);

  return bytes;
};

const assertFrozen = (edit) => {
  const bytes = buildLevel();
  const copy = bytes.slice();

  edit(bytes);
  assert.deepEqual(bytes, copy);
};

describe("the free entries of the scenario array", () => {
  it("never uses entry 0 and takes the lowest entry that is all 0", () => {
    const bytes = buildLevel();

    assert.equal(findFreeEntry(bytes), 1);
    assert.equal(countFreeEntries(bytes), 2044);
    assert.equal(findScriptFiller(bytes), 0);
  });

  it("reads the filler of the file from byte 5 of entry 0 and takes only an entry of that form", () => {
    const bytes = fillUnusedEntries(buildLevel(), 222);

    bytes[stepAt(1)] = 5;
    bytes[stepAt(2) + 5] = 0;

    assert.equal(findScriptFiller(bytes), 222);
    assert.equal(findFreeEntry(bytes), 3);
    assert.equal(countFreeEntries(bytes), 2042);
  });

  it("does not take an entry that a chain of no pedestrian names, or that a pedestrian names", () => {
    const bytes = buildLevel();

    writeScriptStep(bytes, 100, { type: 9, next: 1 * 8 });
    writeUint16(bytes, pedestrianAt(21) + 38, 2 * 8);

    assert.equal(findFreeEntry(bytes), 3);
  });

  it("finds the script and the place of a step, and nothing for an entry of no script", () => {
    const bytes = buildLevel();

    assert.deepEqual(findStepOwner(bytes, 9).ref, PED);
    assert.equal(findStepOwner(bytes, 9).order, 1);
    assert.equal(findStepOwner(bytes, 7), null);
  });
});

describe("setStepType", () => {
  it("writes a step with no field for a type that has none, and keeps the next field", () => {
    const changed = setStepType(buildLevel(), 5, 9);

    assert.deepEqual(readStepBytes(changed, 5), [72, 0, 0, 0, 0, 0, 0, 9]);
    assert.deepEqual(listChangedPositions(buildLevel(), changed), [97128 + 5 * 8 + 4, 97128 + 5 * 8 + 5, 97128 + 5 * 8 + 6, 97128 + 5 * 8 + 7]);
  });

  it("gives a wait step the count 50 and a step with a position the place of the last point before it", () => {
    const bytes = buildLevel();

    assert.deepEqual(readStepBytes(setStepType(bytes, 6, 5), 6), [0, 0, 50, 0, 0, 0, 0, 5]);
    assert.deepEqual(readStepBytes(setStepType(bytes, 6, 8), 6), [0, 0, 0, 0, 60, 80, 2, 8]);
  });

  it("takes the place of the nearest point before the step, not of the first point", () => {
    const bytes = setStepPosition(setStepType(buildLevel(), 9, 1), 9, { x: 70, z: 90, level: 4 });

    assert.deepEqual(readStepBytes(setStepType(bytes, 6, 1), 6), [0, 0, 0, 0, 70, 90, 4, 1]);
    assert.deepEqual(readStepBytes(addStep(bytes, 6, 8).bytes, 1), [0, 0, 0, 0, 70, 90, 4, 8]);
  });

  it("uses the half tile and the level of the pedestrian when no step before has a position", () => {
    const bytes = setStepType(buildLevel(), 5, 9);

    assert.deepEqual(readStepBytes(setStepType(bytes, 5, 1), 5), [72, 0, 0, 0, 61, 81, 1, 1]);
  });

  it("keeps the position between the types 1 and 8, and drops the count of a wait step", () => {
    const bytes = buildLevel();

    assert.deepEqual(readStepBytes(setStepType(bytes, 5, 8), 5), [72, 0, 0, 0, 60, 80, 2, 8]);
    assert.deepEqual(readStepBytes(setStepType(bytes, 9, 2), 9), [48, 0, 0, 0, 0, 0, 0, 2]);
  });

  it("keeps a link that names an entity of the kind of the new type, and drops a different one", () => {
    const bytes = setStepTarget(setStepType(buildLevel(), 6, 6), 6, OTHER);
    const link = linkTo(pedestrianAt(21));

    assert.deepEqual(readStepBytes(setStepType(bytes, 6, 4), 6), [0, 0, link & 0xff, link >> 8, 0, 0, 0, 4]);
    assert.deepEqual(readStepBytes(setStepType(bytes, 6, 2), 6), [0, 0, 0, 0, 0, 0, 0, 2]);
  });

  it("returns the same bytes for the type that the step has, and restores the bytes there and back", () => {
    const bytes = buildLevel();

    assert.equal(setStepType(bytes, 6, 9), bytes);
    assert.deepEqual(setStepType(setStepType(bytes, 6, 3), 6, 9), bytes);
    assertFrozen((level) => setStepType(level, 6, 3));
  });

  it("refuses a type with no handler and an entry of no script", () => {
    const bytes = buildLevel();

    assert.equal(checkStepType(bytes, 5, 0), "the game code handles the step types 1 to 11");
    assert.equal(checkStepType(bytes, 5, 12), "the game code handles the step types 1 to 11");
    assert.equal(checkStepType(bytes, 5, 11), null);
    assert.equal(checkStepType(bytes, 5, 1.5), "the game code handles the step types 1 to 11");
    assert.equal(checkStepType(bytes, 7, 1), "it is not a step of the script of a pedestrian");
    assert.throws(() => setStepType(bytes, 7, 1), /Cannot change step 7: it is not a step/);
  });

  it("refuses a step of a chain that does not end", () => {
    const bytes = buildLevel();

    writeUint16(bytes, stepAt(6), 5 * 8);

    assert.equal(checkStepType(bytes, 9, 1), "the chain of the script does not end correctly");
  });

  it("refuses a step of an entry that two scripts use", () => {
    const bytes = buildLevel();

    writeUint16(bytes, pedestrianAt(21) + 40, 9 * 8);
    writeUint16(bytes, pedestrianAt(21) + 38, 9 * 8);

    assert.equal(checkStepType(bytes, 5, 9), "another script uses an entry of this script");
  });
});

describe("setStepPosition", () => {
  it("writes the three position bytes of a step of type 1 or 8", () => {
    const bytes = buildLevel();
    const moved = setStepPosition(bytes, 5, { x: 10, z: 11, level: 3 });

    assert.deepEqual(readStepBytes(moved, 5), [72, 0, 0, 0, 10, 11, 3, 1]);
    assert.deepEqual(listChangedPositions(bytes, moved), [97128 + 40 + 4, 97128 + 40 + 5, 97128 + 40 + 6]);
    assert.equal(setStepPosition(bytes, 5, { x: 60, z: 80, level: 2 }), bytes);
    assert.deepEqual(setStepPosition(moved, 5, { x: 60, z: 80, level: 2 }), bytes);
  });

  it("refuses a step with no position, a half tile outside the map and a level above the map", () => {
    const bytes = buildLevel();

    assert.equal(checkStepPosition(bytes, 9, { x: 1, z: 1, level: 1 }, MAP_SIZE), "only a step of type 1 or 8 has a position");
    assert.equal(checkStepPosition(bytes, 5, { x: 255, z: 191, level: 12 }, MAP_SIZE), null);
    assert.equal(checkStepPosition(bytes, 5, { x: 256, z: 1, level: 1 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkStepPosition(bytes, 5, { x: 1, z: 192, level: 1 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkStepPosition(bytes, 5, { x: 1, z: 1, level: 13 }, MAP_SIZE), "the level must be a whole number from 0 to 12");
    assert.equal(checkStepPosition(bytes, 5, { x: 1, z: 1, level: -1 }, MAP_SIZE), "the level must be a whole number from 0 to 12");
    assert.equal(checkStepPosition(bytes, 7, { x: 1, z: 1, level: 1 }, MAP_SIZE), "it is not a step of the script of a pedestrian");
    assert.throws(() => setStepPosition(bytes, 9, { x: 1, z: 1, level: 1 }), /Cannot move step 9/);
  });
});

describe("setStepTarget", () => {
  const buildWithTypes = () => setStepType(setStepType(buildLevel(), 9, 2), 6, 6);

  it("writes the link of a step of type 2 to a vehicle and of type 6 to a pedestrian", () => {
    const bytes = buildWithTypes();
    const withVehicle = setStepTarget(bytes, 9, VEHICLE);
    const withPedestrian = setStepTarget(bytes, 6, OTHER);

    assert.equal(readUint16(withVehicle, 97128 + 9 * 8 + 2), 56328 + 3 * 42 - 32774);
    assert.deepEqual(listChangedPositions(bytes, withVehicle), [97128 + 9 * 8 + 2, 97128 + 9 * 8 + 3]);
    assert.equal(readUint16(withPedestrian, 97128 + 6 * 8 + 2), 32776 + 21 * 92 - 32774);
    assert.equal(setStepTarget(withVehicle, 9, VEHICLE), withVehicle);
  });

  it("refuses the wrong kind, a free slot, the pedestrian of the script and a step with no link", () => {
    const bytes = buildWithTypes();

    assert.equal(checkStepTarget(bytes, 9, OTHER), "a step of type 2 names a vehicle");
    assert.equal(checkStepTarget(bytes, 6, VEHICLE), "a step of type 6 names a pedestrian");
    assert.equal(checkStepTarget(bytes, 9, { kind: "vehicle", index: 4 }), "the slot is not in use");
    assert.equal(checkStepTarget(bytes, 6, PED), "it is the pedestrian of the script");
    assert.equal(checkStepTarget(bytes, 5, VEHICLE), "only a step of type 2, 4 or 6 names an entity");
    assert.equal(checkStepTarget(bytes, 7, VEHICLE), "it is not a step of the script of a pedestrian");
    assert.throws(() => setStepTarget(bytes, 9, OTHER), /Cannot set the target of step 9/);
  });
});

describe("setStepCount", () => {
  it("writes the count as a plain number in the link field of a step of type 5", () => {
    const bytes = buildLevel();
    const changed = setStepCount(bytes, 9, 500);

    assert.equal(readUint16(changed, 97128 + 9 * 8 + 2), 500);
    assert.deepEqual(listChangedPositions(bytes, changed), [97128 + 9 * 8 + 2, 97128 + 9 * 8 + 3]);
    assert.equal(setStepCount(bytes, 9, 100), bytes);
  });

  it("accepts 1 to 500 only, because the game ends a larger count at once", () => {
    const bytes = buildLevel();
    const reason = "the count must be a whole number from 1 to 500: the game ends a larger count at once";

    assert.deepEqual([1, 500].map((count) => checkStepCount(bytes, 9, count)), [null, null]);
    assert.deepEqual([0, 501, 2.5].map((count) => checkStepCount(bytes, 9, count)), [reason, reason, reason]);
    assert.equal(checkStepCount(bytes, 5, 10), "only a step of type 5 has a count");
    assert.equal(checkStepCount(bytes, 7, 10), "it is not a step of the script of a pedestrian");
    assert.throws(() => setStepCount(bytes, 9, 0), /Cannot set the count of step 9/);
  });
});

describe("addStep and removeStep", () => {
  it("puts the new step in the lowest free entry, after the step, with the 8 bytes of a new step", () => {
    const bytes = buildLevel();
    const { bytes: added, index } = addStep(bytes, 5, 8);

    assert.equal(index, 1);
    assert.deepEqual(readStepBytes(added, 1), [72, 0, 0, 0, 60, 80, 2, 8]);
    assert.deepEqual(readStepBytes(added, 5), [8, 0, 0, 0, 60, 80, 2, 1]);
    assert.deepEqual(listChangedPositions(bytes, added), [97128 + 8, 97128 + 12, 97128 + 13, 97128 + 14, 97128 + 15, 97128 + 40]);
    assert.deepEqual(validateScripts(added), []);
  });

  it("adds at the end of the script with a next field of 0", () => {
    const { bytes: added, index } = addStep(buildLevel(), 6, 5);

    assert.deepEqual(readStepBytes(added, index), [0, 0, 50, 0, 0, 0, 0, 5]);
    assert.equal(readUint16(added, 97128 + 6 * 8), 8);
  });

  it("writes each byte of an entry that held the filler of the file", () => {
    const bytes = fillUnusedEntries(buildLevel(), 222);
    const { bytes: added } = addStep(bytes, 6, 9);

    assert.deepEqual(readStepBytes(added, 1), [0, 0, 0, 0, 0, 0, 0, 9]);
    assert.deepEqual(removeStep(added, 1), bytes);
  });

  it("restores the bytes when the new step leaves again", () => {
    const bytes = buildLevel();

    assert.deepEqual(removeStep(addStep(bytes, 5, 1).bytes, 1), bytes);
    assert.deepEqual(removeStep(addStep(bytes, 6, 2).bytes, 1), bytes);
    assertFrozen((level) => addStep(level, 5, 1));
    assertFrozen((level) => removeStep(level, 9));
  });

  it("refuses a type with no handler, an entry of no script and a full array", () => {
    const bytes = buildLevel();
    const full = buildLevel();

    for (let index = 1; index < 2048; index += 1) {
      full[stepAt(index) + 5] = full[stepAt(index) + 7] === 0 ? 1 : full[stepAt(index) + 5];
    }

    assert.equal(checkAddStep(bytes, 5, 12), "the game code handles the step types 1 to 11");
    assert.equal(checkAddStep(bytes, 7, 1), "it is not a step of the script of a pedestrian");
    assert.equal(checkAddStep(full, 5, 1), "no free script entry: 2047 of 2047 in use");
    assert.throws(() => addStep(bytes, 7, 1), /Cannot add a step after step 7/);
  });

  it("removes a middle step: the step before names the step after, and the entry becomes free", () => {
    const bytes = buildLevel();
    const removed = removeStep(bytes, 9);

    assert.deepEqual(readStepBytes(removed, 9), [0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(readUint16(removed, 97128 + 5 * 8), 6 * 8);
    assert.deepEqual(listChangedPositions(bytes, removed), [97128 + 40, 97128 + 72, 97128 + 74, 97128 + 79]);
  });

  it("removes the last step: the step before ends the chain", () => {
    const removed = removeStep(buildLevel(), 6);

    assert.equal(readUint16(removed, 97128 + 9 * 8), 0);
    assert.deepEqual(readStepBytes(removed, 6), [0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("removes the first step: the pedestrian names the second step as its first and its current step", () => {
    const removed = removeStep(buildLevel(), 5);

    assert.equal(readUint16(removed, pedestrianAt(20) + 40), 9 * 8);
    assert.equal(readUint16(removed, pedestrianAt(20) + 38), 9 * 8);
    assert.deepEqual(readStepBytes(removed, 5), [0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(validateScripts(removed), []);
  });

  it("keeps the current step when it stays in the script, and goes to the first step when it leaves", () => {
    const bytes = buildLevel();

    writeUint16(bytes, pedestrianAt(20) + 38, 6 * 8);

    assert.equal(readUint16(removeStep(bytes, 9), pedestrianAt(20) + 38), 6 * 8);
    assert.equal(readUint16(removeStep(bytes, 6), pedestrianAt(20) + 38), 5 * 8);
    assert.equal(readUint16(removeStep(bytes, 6), pedestrianAt(20) + 40), 5 * 8);
  });

  it("restores the filler of the file in the freed entry", () => {
    const removed = removeStep(fillUnusedEntries(buildLevel(), 186), 9);

    assert.deepEqual(readStepBytes(removed, 9), [0, 0, 0, 0, 0, 186, 0, 0]);
  });

  it("refuses the only step of a script", () => {
    const bytes = removeStep(removeStep(buildLevel(), 9), 6);

    assert.equal(checkRemoveStep(bytes, 5), "it is the only step: delete the script");
    assert.equal(checkRemoveStep(bytes, 9), "it is not a step of the script of a pedestrian");
    assert.throws(() => removeStep(bytes, 5), /Cannot remove step 5/);
  });
});

describe("moveStep", () => {
  it("swaps the content of the two entries and keeps their next fields", () => {
    const bytes = buildLevel();
    const moved = moveStep(bytes, 9, -1);

    assert.deepEqual(readStepBytes(moved, 5), [72, 0, 100, 0, 0, 0, 0, 5]);
    assert.deepEqual(readStepBytes(moved, 9), [48, 0, 0, 0, 60, 80, 2, 1]);
    assert.equal(readUint16(moved, pedestrianAt(20) + 40), 5 * 8);
    assert.deepEqual(validateScripts(moved), []);
  });

  it("moves down like the step after it moves up, and restores the bytes up and down", () => {
    const bytes = buildLevel();

    assert.deepEqual(moveStep(bytes, 5, 1), moveStep(bytes, 9, -1));
    assert.deepEqual(moveStep(moveStep(bytes, 9, 1), 6, -1), bytes);
    assertFrozen((level) => moveStep(level, 9, 1));
  });

  it("refuses the first step up, the last step down and an entry of no script", () => {
    const bytes = buildLevel();

    assert.equal(checkMoveStep(bytes, 5, -1), "it is the first step");
    assert.equal(checkMoveStep(bytes, 6, 1), "it is the last step");
    assert.equal(checkMoveStep(bytes, 6, -1), null);
    assert.equal(checkMoveStep(bytes, 7, 1), "it is not a step of the script of a pedestrian");
    assert.throws(() => moveStep(bytes, 5, -1), /Cannot move step 5: it is the first step/);
  });
});

describe("createScript", () => {
  it("writes one step in the lowest free entry and makes the pedestrian run it: status 1, byte 11 and +88 are 0", () => {
    const bytes = buildLevel();

    bytes[pedestrianAt(21) + 25] = 29;
    bytes[pedestrianAt(21) + 11] = 16;
    bytes[pedestrianAt(21) + 88] = 29;
    bytes[pedestrianAt(21) + 84] = 16;

    const { bytes: created, index } = createScript(bytes, OTHER, 1);

    assert.equal(index, 1);
    assert.deepEqual(readStepBytes(created, 1), [0, 0, 0, 0, 63, 81, 1, 1]);
    assert.deepEqual(listChangedPositions(bytes, created), [
      32776 + 21 * 92 + 11,
      32776 + 21 * 92 + 25,
      32776 + 21 * 92 + 38,
      32776 + 21 * 92 + 40,
      32776 + 21 * 92 + 88,
      97128 + 8 + 4,
      97128 + 8 + 5,
      97128 + 8 + 6,
      97128 + 8 + 7,
    ]);
    assert.equal(created[pedestrianAt(21) + 25], 1);
    assert.equal(created[pedestrianAt(21) + 11], 0);
    assert.equal(created[pedestrianAt(21) + 88], 0);
    assert.equal(readUint16(created, pedestrianAt(21) + 40), 8);
    assert.equal(readUint16(created, pedestrianAt(21) + 38), 8);
    assert.deepEqual(validateScripts(created), []);
    assert.deepEqual(validateLevelLinks(created), validateLevelLinks(bytes));
  });

  it("refuses a pedestrian with a script, a dead one, one in a vehicle, a free slot and a vehicle", () => {
    const bytes = buildLevel();
    const dead = buildLevel();
    const driver = buildLevel();

    dead[pedestrianAt(21) + 10] = 13;
    dead[pedestrianAt(21) + 11] = 17;
    driver[pedestrianAt(21) + 10] = 5;

    assert.equal(checkCreateScript(bytes, PED, 9), "it has a script already");
    assert.equal(checkCreateScript(bytes, OTHER, 9), null);
    assert.equal(checkCreateScript(bytes, OTHER, 0), "the game code handles the step types 1 to 11");
    assert.equal(checkCreateScript(dead, OTHER, 9), "it is dead");
    assert.equal(checkCreateScript(driver, OTHER, 9), "it is inside a vehicle: take it out first");
    assert.equal(checkCreateScript(bytes, { kind: "pedestrian", index: 22 }, 9), "the slot is not in use");
    assert.equal(checkCreateScript(bytes, VEHICLE, 9), "only a pedestrian has a script");
    assert.throws(() => createScript(bytes, PED, 9), /Cannot give a script to pedestrian 20: it has a script already/);
  });

  it("refuses when no entry is free", () => {
    const full = buildLevel();

    for (let index = 1; index < 2048; index += 1) {
      full[stepAt(index)] = 1;
    }

    assert.equal(checkCreateScript(full, OTHER, 9), "no free script entry: 2047 of 2047 in use");
  });
});

describe("deleteScript and releaseScript", () => {
  it("frees each entry and gives the pedestrian the standing state", () => {
    const bytes = buildLevel();

    writeUint16(bytes, pedestrianAt(20) + 44, 77);
    writeUint16(bytes, pedestrianAt(20) + 46, 78);
    writeUint16(bytes, pedestrianAt(20) + 48, 79);
    writeUint16(bytes, pedestrianAt(20) + 50, 80);
    bytes[pedestrianAt(20) + 88] = 3;
    bytes[pedestrianAt(20) + 11] = 16;

    const deleted = deleteScript(bytes, PED, "standing");
    const ped = pedestrianAt(20);

    assert.deepEqual([5, 9, 6].map((index) => readStepBytes(deleted, index)), [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ]);
    assert.deepEqual([38, 40, 44, 46, 48, 50].map((field) => readUint16(deleted, ped + field)), [0, 0, 0, 0, 79, 0]);
    assert.deepEqual([deleted[ped + 25], deleted[ped + 11], deleted[ped + 88]], [0, 0, 0]);
    assert.deepEqual(validateScripts(deleted), []);
    assertFrozen((level) => deleteScript(level, PED, "standing"));
  });

  it("gives the wander state: status 29, byte 11 = 16 and +88 = 29, and restores the filler", () => {
    const deleted = deleteScript(fillUnusedEntries(buildLevel(), 204), PED, "wander");
    const ped = pedestrianAt(20);

    assert.deepEqual([deleted[ped + 25], deleted[ped + 11], deleted[ped + 88]], [29, 16, 29]);
    assert.deepEqual(readStepBytes(deleted, 9), [0, 0, 0, 0, 0, 204, 0, 0]);
  });

  it("restores the bytes of a pedestrian that stood or walked around before it got a script", () => {
    const standing = buildLevel();
    const wandering = buildLevel();

    wandering[pedestrianAt(21) + 25] = 29;
    wandering[pedestrianAt(21) + 11] = 16;
    wandering[pedestrianAt(21) + 88] = 29;

    assert.deepEqual(deleteScript(createScript(standing, OTHER, 9).bytes, OTHER, "standing"), standing);
    assert.deepEqual(deleteScript(createScript(wandering, OTHER, 1).bytes, OTHER, "wander"), wandering);
  });

  it("refuses a pedestrian with no script, a broken chain, a pedestrian in a vehicle and an end state that is not known", () => {
    const bytes = buildLevel();
    const broken = buildLevel();
    const driver = buildLevel();

    writeUint16(broken, stepAt(6), 9 * 8);
    driver[pedestrianAt(20) + 10] = 5;

    assert.equal(checkDeleteScript(bytes, OTHER, "standing"), "it has no script");
    assert.equal(checkDeleteScript(bytes, PED, "standing"), null);
    assert.equal(checkDeleteScript(bytes, PED, "wander"), null);
    assert.equal(checkDeleteScript(bytes, PED, "sits"), "the state after the delete must be standing or wander");
    assert.equal(checkDeleteScript(broken, PED, "standing"), "the chain of the script does not end correctly");
    assert.equal(checkDeleteScript(driver, PED, "standing"), "it is inside a vehicle: take it out first");
    assert.equal(checkDeleteScript(bytes, VEHICLE, "standing"), "only a pedestrian has a script");
    assert.throws(() => deleteScript(bytes, OTHER, "standing"), /Cannot delete the script of pedestrian 21: it has no script/);
  });

  it("releases the entries and does not write to the slot of the pedestrian", () => {
    const bytes = buildLevel();
    const released = releaseScript(bytes, PED);

    assert.deepEqual(listChangedPositions(bytes, released), [97128 + 40, 97128 + 44, 97128 + 45, 97128 + 46, 97128 + 47, 97128 + 55, 97128 + 72, 97128 + 74, 97128 + 79]);
    assert.equal(releaseScript(bytes, OTHER), bytes);
    assert.equal(checkReleaseScript(bytes, OTHER), null);
    assert.equal(checkReleaseScript(bytes, PED), null);
    assert.equal(checkReleaseScript(bytes, VEHICLE), "only a pedestrian has a script");
    assertFrozen((level) => releaseScript(level, PED));
  });

  it("does not release a chain that does not end", () => {
    const broken = buildLevel();

    writeUint16(broken, stepAt(6), 9 * 8);

    assert.equal(checkReleaseScript(broken, PED), "the chain of the script does not end correctly");
    assert.throws(() => releaseScript(broken, PED), /Cannot free the script of pedestrian 20/);
  });
});

describe("validateScripts", () => {
  it("finds nothing in a level with sound scripts", () => {
    assert.deepEqual(validateScripts(buildLevel()), []);
  });

  it("finds a chain that does not end, a current step outside the chain and a step with the type 0", () => {
    const looped = buildLevel();
    const outside = buildLevel();
    const unused = buildLevel();

    writeUint16(looped, stepAt(6), 5 * 8);
    writeUint16(outside, pedestrianAt(20) + 38, 7 * 8);
    unused[stepAt(9) + 7] = 0;

    assert.deepEqual(validateScripts(looped), [{ type: "broken-chain", index: 20 }]);
    assert.deepEqual(validateScripts(outside), [{ type: "current-outside", index: 20 }]);
    assert.deepEqual(validateScripts(unused), [{ type: "unused-step", index: 9 }]);
  });

  it("finds script fields that do not name an entry", () => {
    const odd = buildLevel();
    const far = buildLevel();
    const noStart = buildLevel();

    writeUint16(odd, pedestrianAt(20) + 40, 41);
    writeUint16(far, pedestrianAt(20) + 38, 2048 * 8);
    writeUint16(noStart, pedestrianAt(21) + 38, 8);

    assert.deepEqual(validateScripts(odd).filter(({ type }) => type === "bad-start"), [{ type: "bad-start", index: 20 }]);
    assert.deepEqual(validateScripts(far), [{ type: "bad-start", index: 20 }]);
    assert.deepEqual(validateScripts(noStart), [{ type: "bad-start", index: 21 }]);
  });

  it("finds an entry in two scripts, an entry with a type in no script and a type in entry 0", () => {
    const shared = buildLevel();
    const orphan = buildLevel();
    const zero = buildLevel();

    writeUint16(shared, pedestrianAt(21) + 40, 6 * 8);
    writeUint16(shared, pedestrianAt(21) + 38, 6 * 8);
    writeScriptStep(orphan, 300, { type: 9 });
    zero[stepAt(0) + 7] = 9;

    assert.deepEqual(validateScripts(shared), [{ type: "shared-entry", index: 6 }]);
    assert.deepEqual(validateScripts(orphan), [{ type: "orphan", index: 300 }]);
    assert.deepEqual(validateScripts(zero), [{ type: "entry-zero", index: 0 }]);
  });
});

describe("the warnings of a script", () => {
  it("tells that the game does not run the script of a pedestrian of the block of the human player", () => {
    const bytes = buildLevel();

    assert.equal(findIgnoredReason(bytes, { kind: "pedestrian", index: 7 }), "The game does not run this script: the slots 0 to 7 are the block of the human player.");
    assert.equal(findIgnoredReason(bytes, { kind: "pedestrian", index: 8 }), null);
    assert.equal(findIgnoredReason(bytes, PED), null);
  });

  it("tells that the game does not run the script of a computer agent", () => {
    const bytes = buildLevel();

    placeAgents(bytes, 50, 50, [8, 9]);
    bytes[114082] = 2;
    bytes[114083] = 2;

    assert.equal(findIgnoredReason(bytes, { kind: "pedestrian", index: 9 }), "The game does not run this script: the setup makes this pedestrian a computer agent and sets its status to 0.");
    assert.equal(findIgnoredReason(bytes, { kind: "pedestrian", index: 10 }), null);
  });

  it("lists a step of type 2 with no vehicle, a count above 500, a type with no handler and a train stop of a pedestrian that drives no train", () => {
    const bytes = buildLevel();

    writeScriptStep(bytes, 5, { type: 2, next: 72, link: linkTo(pedestrianAt(21)) });
    writeScriptStep(bytes, 9, { type: 5, next: 48, link: 501 });
    writeScriptStep(bytes, 6, { type: 10, next: 64 });
    writeScriptStep(bytes, 8, { type: 12 });

    assert.deepEqual(listScriptProblems(bytes, PED), [
      { index: 5, texts: ["It names no vehicle."] },
      { index: 9, texts: ["The count is above 500, so the wait ends at once."] },
      { index: 6, texts: ["In the game files only the driver of a train head has this step."] },
      { index: 8, texts: ["The game code has no handler for the type 12."] },
    ]);
  });

  it("accepts a vehicle link, a count of 500 and a train stop of the driver of a train head", () => {
    const bytes = buildLevel();

    writeScriptStep(bytes, 5, { type: 2, next: 72, link: linkTo(vehicleAt(3)) });
    writeScriptStep(bytes, 9, { type: 5, next: 48, link: 500 });
    writeScriptStep(bytes, 6, { type: 10 });
    writeUint16(bytes, pedestrianAt(20) + 36, linkTo(vehicleAt(3)));

    assert.deepEqual(listScriptProblems(bytes, PED).map(({ index }) => index), [6]);

    bytes[vehicleAt(3) + 25] = 5;
    assert.deepEqual(listScriptProblems(bytes, PED), []);

    bytes[vehicleAt(3) + 25] = 8;
    assert.deepEqual(listScriptProblems(bytes, PED), []);

    bytes[vehicleAt(3) + 25] = 9;
    assert.deepEqual(listScriptProblems(bytes, PED).map(({ index }) => index), [6]);

    bytes[vehicleAt(3) + 25] = 4;
    assert.deepEqual(listScriptProblems(bytes, PED).map(({ index }) => index), [6]);
  });
});

describe("checkScriptFindings", () => {
  it("finds nothing for a sound level", () => {
    const bytes = buildLevel();

    assert.deepEqual(checkScriptFindings(bytes, bytes), []);
  });

  it("reports a fault that the loaded file does not have as an error, and the faults of the loaded file in one line", () => {
    const loaded = buildLevel();

    writeScriptStep(loaded, 300, { type: 9 });
    writeScriptStep(loaded, 301, { type: 9 });

    const edited = loaded.slice();

    writeScriptStep(edited, 400, { type: 9 });
    writeUint16(edited, pedestrianAt(20) + 38, 7 * 8);

    assert.deepEqual(checkScriptFindings(edited, loaded), [
      { category: "script-new", severity: "error", text: "new script fault (current-outside) at pedestrian 20", ref: PED },
      { category: "script-new", severity: "error", text: "new script fault (orphan) at script entry 400", ref: null },
      {
        category: "script-loaded",
        severity: "info",
        text: "the loaded file has 2 script faults already: 2 orphan. The editor does not use these entries.",
        ref: null,
      },
    ]);
  });

  it("warns about a script that the game does not run, a script with the status 0 and a step that cannot work", () => {
    const bytes = buildLevel();

    placeStandingPedestrian(bytes, 3, 60, 60);
    giveScript(bytes, 3, [{ index: 50, type: 2 }]);
    bytes[pedestrianAt(3) + 25] = 0;

    assert.deepEqual(checkScriptFindings(bytes, bytes), [
      {
        category: "script-ignored",
        severity: "warning",
        text: "pedestrian 3 has a script. The game does not run this script: the slots 0 to 7 are the block of the human player.",
        ref: { kind: "pedestrian", index: 3 },
      },
      {
        category: "script-status",
        severity: "warning",
        text: "pedestrian 3 has a script and the status 0. From the game code, a pedestrian with the status 0 never starts its script.",
        ref: { kind: "pedestrian", index: 3 },
      },
      { category: "script-step", severity: "warning", text: "pedestrian 3, script entry 50: It names no vehicle.", ref: { kind: "pedestrian", index: 3 } },
    ]);
  });

  it("lists the steps that end the mission as information", () => {
    const bytes = buildLevel();

    writeScriptStep(bytes, 9, { type: 7, next: 48 });
    writeScriptStep(bytes, 6, { type: 11 });

    assert.deepEqual(checkScriptFindings(bytes, bytes), [
      { category: "script-mission", severity: "info", text: "pedestrian 20, script entry 9: a step of type 7 makes the mission fail at once", ref: PED },
      { category: "script-mission", severity: "info", text: "pedestrian 20, script entry 6: a step of type 11 makes the mission succeed at once", ref: PED },
    ]);
  });
});

describe("removeStep of the first step", () => {
  // The script of pedestrian 20 is 5 -> 9 -> 6
  const removeFirst = (current) => {
    const bytes = buildLevel();
    writeUint16(bytes, pedestrianAt(20) + 38, current * 8);
    const removed = removeStep(bytes, 5);

    return [40, 38].map((field) => readUint16(removed, pedestrianAt(20) + field) / 8);
  };

  it("keeps the current step when it is a later step", () => {
    assert.deepEqual(removeFirst(6), [9, 6]);
    assert.deepEqual(removeFirst(9), [9, 9]);
  });

  it("makes the new first step the current step when the removed step was the current step", () => {
    assert.deepEqual(removeFirst(5), [9, 9]);
  });

  it("makes the new first step the current step when the current step is not in the script", () => {
    assert.deepEqual(removeFirst(0), [9, 9]);
  });
});

describe("the number of a step whose type names no entity", () => {
  // The numbers 94 and 23596 are the links of pedestrian 1 and of vehicle 1
  const withStep = (type, link) => {
    const bytes = buildLevel();
    writeUint16(bytes, stepAt(9) + 2, link);
    bytes[stepAt(9) + 7] = type;

    return bytes;
  };

  it("does not become a link when the step gets a type that names an entity", () => {
    [1, 3, 5, 7, 8, 9, 10, 11].forEach((type) => {
      assert.deepEqual(readStepBytes(setStepType(withStep(type, 94), 9, 6), 9).slice(2, 4), [0, 0], `type ${type} to 6`);
      assert.deepEqual(readStepBytes(setStepType(withStep(type, 23596), 9, 2), 9).slice(2, 4), [0, 0], `type ${type} to 2`);
    });
  });

  it("stays a link between the types 4 and 6, which both name a pedestrian", () => {
    assert.deepEqual(readStepBytes(setStepType(withStep(4, 94), 9, 6), 9).slice(2, 4), [94, 0]);
    assert.deepEqual(readStepBytes(setStepType(withStep(6, 94), 9, 2), 9).slice(2, 4), [0, 0]);
  });
});
