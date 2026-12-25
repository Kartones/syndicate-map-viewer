import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildEmptyLevel,
  linkTo,
  listChangedPositions,
  pedestrianAt,
  placeList,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../test-support/game-level.js";
import { checkDelete } from "./game-edit.js";
import {
  MAX_OBJECTIVES,
  addObjective,
  checkAddObjective,
  checkMoveObjective,
  checkObjectiveFindings,
  checkRemoveObjective,
  checkRetarget,
  checkSetObjectivePosition,
  checkSetObjectiveType,
  listObjectiveTypes,
  listObjectiveWarnings,
  moveObjective,
  objectiveName,
  objectivePositionOfEntity,
  objectivePositionOfTile,
  objectiveRule,
  objectiveTargetKind,
  parseObjectives,
  removeObjective,
  setObjectivePosition,
  setObjectiveTarget,
  setObjectiveType,
} from "./game-objectives.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };

/*
  The objectives start at 113970 and an entry has 14 bytes: a status of 4 bytes, the type, the link and the position.
  Objective 0 (type at 113974): type 2, target pedestrian 0 (link 2). Objective 1 (type at 113988): type 16 at
  5644, 12164, 256. Entry 2 has the type 0 and ends the list. Entry 3 (type at 114016) has a type and names
  vehicle 1 (link 23596), but it is after the end.
  The 8 entries end at 114082, where the setup of the computer players starts: here 1, 0, 2, 0 at 114086.
  Tile (3, 2): pedestrian 0 (32776), pedestrian 1 (32868, link 94), vehicle 1 (56370).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [pedestrianAt(0), pedestrianAt(1), vehicleAt(1)], [1, 1, 2]);
  writeUint16(bytes, 113974, 2);
  writeUint16(bytes, 113974 + 2, 2);
  writeUint16(bytes, 113988, 16);
  [5644, 12164, 256].forEach((value, position) => writeUint16(bytes, 113988 + 4 + position * 2, value));
  writeUint16(bytes, 114016, 1);
  writeUint16(bytes, 114016 + 2, 23596);
  bytes.set([1, 0, 2, 0], 114086);

  return bytes;
};

describe("parseObjectives", () => {
  it("lists the entries up to the first one with the type 0, with the entity or the position of each target", () => {
    assert.deepEqual(parseObjectives(buildLevel()), [
      { index: 0, status: 0, type: 2, name: "kill a pedestrian", target: PEDESTRIAN_0, position: null },
      { index: 1, status: 0, type: 16, name: "go to a place", target: null, position: { tileI: 5644, tileJ: 12164, tileK: 256 } },
    ]);
  });

  it("reads the status of 4 bytes at the start of each entry, which the game sets to 1 for a complete objective", () => {
    const bytes = buildLevel();
    bytes.set([1, 0, 0, 0], 113970);
    bytes.set([4, 3, 2, 1], 113984);

    assert.deepEqual(parseObjectives(bytes).map(({ status }) => status), [1, 16909060]);
  });

  it("lists nothing when the first entry has the type 0", () => {
    assert.deepEqual(parseObjectives(buildEmptyLevel()), []);
  });

  it("reads 8 entries at most, like the game: the setup of the computer players follows them", () => {
    const bytes = buildEmptyLevel();

    for (let index = 0; index < 10; index++) {
      writeUint16(bytes, 113974 + index * 14, 11);
    }

    assert.deepEqual(parseObjectives(bytes).map(({ index }) => index), [0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("gives no target for a link that is not the start of a slot", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974 + 2, 3);

    assert.equal(parseObjectives(bytes)[0].target, null);
  });
});

describe("objectiveName", () => {
  it("names the types that the code of the game handles, and gives the number of the others", () => {
    assert.deepEqual(
      [1, 2, 3, 5, 10, 11, 14, 15, 16, 13, 4].map(objectiveName),
      [
        "persuade a pedestrian", "kill a pedestrian", "protect a pedestrian", "get a weapon", "eliminate the police",
        "eliminate the agents of the computer players", "destroy a vehicle", "use a vehicle", "go to a place", "type 13", "type 4",
      ]
    );
  });
});

describe("objectiveRule", () => {
  it("tells when the game completes an objective of each type", () => {
    assert.equal(objectiveRule(2), "Complete when the target is dead.");
    assert.equal(objectiveRule(14), "Complete when the vehicle is destroyed.");
    assert.equal(objectiveRule(15), "Complete when the driver of the vehicle is an agent of the squad. The mission fails if the vehicle is destroyed.");
    assert.equal(objectiveRule(10), "Complete when no police officer in the slots 8 and up is alive.");
    assert.equal(objectiveRule(11), "Complete when each agent of a computer player is dead or persuaded.");
  });

  it("tells that a protect objective never completes by itself and that a go to a place objective comes last", () => {
    assert.equal(objectiveRule(3), "Never complete by this type. A script step of type 11 ends the mission. The mission fails if the target is dead.");
    assert.equal(objectiveRule(16), "Complete when each living agent of the squad is within 3 tiles of the position. The game checks it only when each earlier objective is complete.");
  });

  it("tells that a type with no handler in the game code never completes", () => {
    assert.deepEqual([4, 6, 7, 8, 9, 12, 13].map(objectiveRule), Array(7).fill("The game code has no handler for this type, so it never completes."));
  });

  it("has a rule for each named type", () => {
    assert.deepEqual([1, 5].map(objectiveRule), [
      "Complete when the leader of the target is an agent of the squad. The mission fails if the target is dead.",
      "Complete when the owner of the weapon is an agent of the squad.",
    ]);
  });
});

describe("setObjectiveTarget", () => {
  it("writes only the link of the objective", () => {
    const bytes = buildLevel();

    const changed = setObjectiveTarget(bytes, 0, PEDESTRIAN_1);

    assert.deepEqual(listChangedPositions(bytes, changed), [113976]);
    assert.deepEqual(parseObjectives(changed)[0].target, PEDESTRIAN_1);
  });

  it("moves the delete lock from the old target to the new one", () => {
    const bytes = buildLevel();

    const changed = setObjectiveTarget(bytes, 0, PEDESTRIAN_1);

    assert.equal(checkDelete(bytes, PEDESTRIAN_0), "objective 0 points to it");
    assert.equal(checkDelete(bytes, PEDESTRIAN_1), null);
    assert.equal(checkDelete(changed, PEDESTRIAN_0), null);
    assert.equal(checkDelete(changed, PEDESTRIAN_1), "objective 0 points to it");
  });

  it("keeps the delete lock of an entry after the end of the list, but not of the bytes after the 8 entries", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974 + 2, 0);

    assert.equal(checkDelete(bytes, VEHICLE_1), "objective 3 points to it");
    assert.equal(checkDelete(bytes, PEDESTRIAN_0), null);
  });

  it("locks an entity that entry 7 names, with its link at 114074", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974 + 2, 0);
    writeUint16(bytes, 114074, 94);

    assert.equal(checkDelete(bytes, PEDESTRIAN_1), "objective 7 points to it");
  });

  it("writes the link of entry 7 at 114074 when that entry is an objective of the level", () => {
    const bytes = buildEmptyLevel();
    placeList(bytes, 3, 2, [pedestrianAt(0), pedestrianAt(1)], [1, 1]);

    for (let index = 0; index < 8; index++) {
      writeUint16(bytes, 113974 + index * 14, 2);
      writeUint16(bytes, 113976 + index * 14, 2);
    }

    assert.deepEqual(listChangedPositions(bytes, setObjectiveTarget(bytes, 7, PEDESTRIAN_1)), [114074]);
  });

  it("does not change the bytes it receives, and throws when checkRetarget refuses", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    setObjectiveTarget(bytes, 0, PEDESTRIAN_1);

    assert.deepEqual(bytes, copy);
    assert.throws(() => setObjectiveTarget(bytes, 0, VEHICLE_1), /Cannot set the target of objective 0: the target of the objective is a pedestrian/);
  });
});

describe("checkRetarget", () => {
  it("accepts an entity in use of the kind of the old target", () => {
    assert.equal(checkRetarget(buildLevel(), 0, PEDESTRIAN_1), null);
  });

  it("refuses an entity of a different kind, the old target itself and a slot that is not in use", () => {
    assert.equal(checkRetarget(buildLevel(), 0, VEHICLE_1), "the target of the objective is a pedestrian");
    assert.equal(checkRetarget(buildLevel(), 0, PEDESTRIAN_0), "it is the target already");
    assert.equal(checkRetarget(buildLevel(), 0, { kind: "pedestrian", index: 5 }), "the slot is not in use");
  });

  it("refuses an objective with no entity as its target", () => {
    assert.equal(checkRetarget(buildLevel(), 1, PEDESTRIAN_1), "the objective has no entity as its target");
  });

  it("refuses an entry that is not an objective of the level", () => {
    assert.equal(checkRetarget(buildLevel(), 3, PEDESTRIAN_0), "it is not an objective of the level");
    assert.equal(checkRetarget(buildLevel(), 8, PEDESTRIAN_0), "it is not an objective of the level");
  });
});

const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, position) => first + position);

// The entry of objective index starts at 113970 + 14 * index: 113970, 113984, 113998, 114012, ...
const entryBytes = (bytes, index) => [...bytes.subarray(113970 + 14 * index, 113984 + 14 * index)];

describe("the types of an objective", () => {
  it("lists the 9 types that the game code handles, with the kind of entity that each one names", () => {
    assert.deepEqual(listObjectiveTypes().map(({ type, targetKind, hasPosition }) => [type, targetKind, hasPosition]), [
      [1, "pedestrian", false],
      [2, "pedestrian", false],
      [3, "pedestrian", false],
      [5, "weapon", false],
      [10, null, false],
      [11, null, false],
      [14, "vehicle", false],
      [15, "vehicle", false],
      [16, null, true],
    ]);
    assert.deepEqual(listObjectiveTypes()[1], { type: 2, name: "kill a pedestrian", rule: "Complete when the target is dead.", targetKind: "pedestrian", hasPosition: false });
    assert.deepEqual([2, 5, 14, 16, 4].map(objectiveTargetKind), ["pedestrian", "weapon", "vehicle", null, null]);
    assert.equal(MAX_OBJECTIVES, 8);
  });
});

describe("addObjective", () => {
  it("writes the 14 bytes of the first free entry: the status 0, the type, no link and no position", () => {
    const bytes = buildLevel();

    bytes.fill(0xee, 113998, 114012);
    writeUint16(bytes, 113998 + 4, 0);

    const added = addObjective(bytes, 14);

    assert.deepEqual(listChangedPositions(bytes, added), [...range(113998, 114001), 114002, ...range(114004, 114011), 114016]);
    assert.deepEqual(entryBytes(added, 2), [0, 0, 0, 0, 14, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(parseObjectives(added).map(({ type }) => type), [2, 16, 14]);
  });

  it("does not make an old entry after the end of the list a live objective", () => {
    const bytes = buildEmptyLevel();
    writeUint16(bytes, 113974, 10);
    writeUint16(bytes, 113974 + 2 * 14, 2);

    const added = addObjective(bytes, 11);

    assert.deepEqual(parseObjectives(added).map(({ type }) => type), [10, 11]);
    assert.deepEqual(listChangedPositions(bytes, added), [113988, 114002]);
  });

  it("writes nothing after the last entry when the list becomes full", () => {
    const seven = range(1, 7).reduce((bytes) => addObjective(bytes, 10), buildEmptyLevel());
    seven.set([1, 2, 3, 4, 5, 6, 7, 8], 114082);

    assert.deepEqual([...addObjective(seven, 10).subarray(114082, 114090)], [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("adds the first objective of an empty level at 113970", () => {
    const added = addObjective(buildEmptyLevel(), 11);

    assert.deepEqual(listChangedPositions(buildEmptyLevel(), added), [113974]);
    assert.equal(added[113974], 11);
  });

  it("refuses a ninth objective and a type with no handler in the game code", () => {
    const full = range(1, 8).reduce((bytes) => addObjective(bytes, 10), buildEmptyLevel());

    assert.equal(parseObjectives(full).length, 8);
    assert.equal(checkAddObjective(full, 10), "the level has 8 objectives, the most that the game reads");
    assert.equal(checkAddObjective(buildLevel(), 4), "the game code has no handler for the objective type 4");
    assert.equal(checkAddObjective(buildLevel(), 0), "the game code has no handler for the objective type 0");
    assert.equal(checkAddObjective(buildLevel(), 16), null);
    assert.throws(() => addObjective(full, 10), /Cannot add an objective: the level has 8 objectives/);
    assert.deepEqual([...full.subarray(114082, 114090)], [0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("removeObjective", () => {
  it("moves the entries after it one place up and writes 0 to the last one", () => {
    const bytes = addObjective(addObjective(buildLevel(), 14), 1);
    const removed = removeObjective(bytes, 0);

    assert.equal(parseObjectives(bytes).length, 4);
    assert.deepEqual(entryBytes(removed, 0), entryBytes(bytes, 1));
    assert.deepEqual(entryBytes(removed, 1), entryBytes(bytes, 2));
    assert.deepEqual(entryBytes(removed, 2), entryBytes(bytes, 3));
    assert.deepEqual(entryBytes(removed, 3), Array(14).fill(0));
    assert.deepEqual(listChangedPositions(bytes, removed).filter((position) => position < 113970 || position >= 114026), []);
  });

  it("does not move an entry that is after the end of the list", () => {
    const bytes = buildLevel();
    const removed = removeObjective(bytes, 0);

    assert.deepEqual(entryBytes(removed, 1), Array(14).fill(0));
    assert.deepEqual(entryBytes(removed, 2), Array(14).fill(0));
    assert.deepEqual(entryBytes(removed, 3), entryBytes(bytes, 3));
  });

  it("restores the bytes of a level after an add, when the entry was all 0", () => {
    const bytes = buildLevel();

    bytes.fill(0, 114012, 114026);

    assert.deepEqual(removeObjective(addObjective(bytes, 5), 2), bytes);
  });

  it("frees the delete lock of the target", () => {
    const bytes = buildLevel();

    assert.equal(checkDelete(bytes, PEDESTRIAN_0), "objective 0 points to it");
    assert.notEqual(checkDelete(removeObjective(bytes, 0), PEDESTRIAN_0), "objective 0 points to it");
    assert.deepEqual(listChangedPositions(bytes, removeObjective(bytes, 1)), [113988, ...range(113992, 113997)].filter((position) => bytes[position] !== 0));
  });

  it("refuses an entry that is not an objective of the level", () => {
    assert.equal(checkRemoveObjective(buildLevel(), 2), "it is not an objective of the level");
    assert.equal(checkRemoveObjective(buildLevel(), -1), "it is not an objective of the level");
    assert.equal(checkRemoveObjective(buildLevel(), 1), null);
    assert.throws(() => removeObjective(buildLevel(), 3), /Cannot remove objective 3: it is not an objective of the level/);
  });
});

describe("moveObjective", () => {
  it("swaps the 14 bytes of two neighbours, and the opposite move restores the bytes", () => {
    const bytes = buildLevel();
    const moved = moveObjective(bytes, 0, 1);

    assert.deepEqual(entryBytes(moved, 0), entryBytes(bytes, 1));
    assert.deepEqual(entryBytes(moved, 1), entryBytes(bytes, 0));
    assert.deepEqual(listChangedPositions(bytes, moved).filter((position) => position < 113970 || position >= 113998), []);
    assert.deepEqual(moveObjective(moved, 1, -1), bytes);
    assert.deepEqual(moveObjective(bytes, 1, -1), moved);
  });

  it("refuses a move past the first or the last objective, a step that is not 1 and an entry after the end", () => {
    const bytes = buildLevel();

    assert.equal(checkMoveObjective(bytes, 0, -1), "it is the first objective");
    assert.equal(checkMoveObjective(bytes, 1, 1), "it is the last objective");
    assert.equal(checkMoveObjective(bytes, 2, -1), "it is not an objective of the level");
    assert.equal(checkMoveObjective(bytes, 0, 2), "an objective moves one place up or down");
    assert.equal(checkMoveObjective(bytes, 0, 1), null);
    assert.throws(() => moveObjective(bytes, 0, -1), /Cannot move objective 0: it is the first objective/);
  });
});

describe("setObjectiveType", () => {
  it("writes only the type when the target still fits", () => {
    const bytes = buildLevel();
    const changed = setObjectiveType(bytes, 0, 1);

    assert.deepEqual(listChangedPositions(bytes, changed), [113974]);
    assert.equal(changed[113974], 1);
    assert.deepEqual(setObjectiveType(changed, 0, 2), bytes);
    assert.equal(setObjectiveType(bytes, 0, 2), bytes);
  });

  it("clears the link when the new type names a different kind or no entity, which frees the delete lock", () => {
    const bytes = buildLevel();

    assert.deepEqual(listChangedPositions(bytes, setObjectiveType(bytes, 0, 14)), [113974, 113976]);
    assert.deepEqual(listChangedPositions(bytes, setObjectiveType(bytes, 0, 10)), [113974, 113976]);
    assert.deepEqual(listChangedPositions(bytes, setObjectiveType(bytes, 0, 16)), [113974, 113976]);
    assert.equal(parseObjectives(setObjectiveType(bytes, 0, 14))[0].target, null);
    assert.notEqual(checkDelete(setObjectiveType(bytes, 0, 10), PEDESTRIAN_0), "objective 0 points to it");
  });

  it("keeps the position bytes, so a change of a go to a place objective and back restores the bytes", () => {
    const bytes = buildLevel();
    const changed = setObjectiveType(bytes, 1, 11);

    assert.deepEqual(listChangedPositions(bytes, changed), [113988]);
    assert.deepEqual(setObjectiveType(changed, 1, 16), bytes);
  });

  it("refuses a type with no handler and an entry that is not an objective", () => {
    assert.equal(checkSetObjectiveType(buildLevel(), 0, 4), "the game code has no handler for the objective type 4");
    assert.equal(checkSetObjectiveType(buildLevel(), 0, 0), "the game code has no handler for the objective type 0");
    assert.equal(checkSetObjectiveType(buildLevel(), 2, 1), "it is not an objective of the level");
    assert.throws(() => setObjectiveType(buildLevel(), 0, 4), /Cannot change the type of objective 0: the game code has no handler/);
  });
});

describe("setObjectivePosition", () => {
  it("writes the three numbers of 2 bytes at +8 of the entry", () => {
    const bytes = buildLevel();
    const moved = setObjectivePosition(bytes, 1, { tileI: 18304, tileJ: 10368, tileK: 640 });

    assert.deepEqual(listChangedPositions(bytes, moved), [113992, 113993, 113994, 113995, 113996, 113997]);
    assert.deepEqual(parseObjectives(moved)[1].position, { tileI: 18304, tileJ: 10368, tileK: 640 });
    assert.deepEqual(setObjectivePosition(moved, 1, { tileI: 5644, tileJ: 12164, tileK: 256 }), bytes);
    assert.equal(setObjectivePosition(bytes, 1, { tileI: 5644, tileJ: 12164, tileK: 256 }), bytes);
  });

  it("refuses an objective of a different type, a position outside the map and the position 0, 0, 0", () => {
    const bytes = buildLevel();
    const check = (position, index = 1) => checkSetObjectivePosition(bytes, index, position, MAP_SIZE);

    assert.equal(check({ tileI: 300, tileJ: 300, tileK: 0 }), null);
    assert.equal(check({ tileI: 300, tileJ: 300, tileK: 0 }, 0), "only an objective of type 16 has a position");
    assert.equal(check({ tileI: 300, tileJ: 300, tileK: 0 }, 2), "it is not an objective of the level");
    assert.equal(check({ tileI: 128 * 256, tileJ: 300, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 300, tileJ: 96 * 256, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 300, tileJ: 300, tileK: 1537 }), "the position is outside the map");
    assert.equal(check({ tileI: 300, tileJ: 300, tileK: 1536 }), null);
    assert.equal(check({ tileI: 300.5, tileJ: 300, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: -1, tileJ: 300, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 0, tileJ: 0, tileK: 0 }), "the position 0, 0, 0 means no position");
    assert.equal(check({ tileI: 128 * 256 - 1, tileJ: 96 * 256 - 1, tileK: 12 * 128 - 1 }), null);
    assert.throws(() => setObjectivePosition(bytes, 0, { tileI: 300, tileJ: 300, tileK: 0 }), /Cannot set the position of objective 0: only an objective of type 16/);
  });

  it("puts a typed tile at the centre of the tile and at the bottom of the level, like the levels of the game files", () => {
    assert.deepEqual(objectivePositionOfTile({ x: 71, z: 40, level: 2 }), { tileI: 18304, tileJ: 10368, tileK: 256 });
    assert.deepEqual(objectivePositionOfTile({ x: 0, z: 0, level: 0 }), { tileI: 128, tileJ: 128, tileK: 0 });
  });

  it("takes the position of an entity with the altitude at the bottom of its level", () => {
    assert.deepEqual(objectivePositionOfEntity({ tileI: 5644, tileJ: 12164, tileK: 300 }), { tileI: 5644, tileJ: 12164, tileK: 256 });
    assert.deepEqual(objectivePositionOfEntity({ tileI: 1, tileJ: 2, tileK: 127, extra: 9 }), { tileI: 1, tileJ: 2, tileK: 0 });
  });
});

describe("the target of an objective that has none yet", () => {
  it("accepts an entity of the kind that the type names, and writes the link", () => {
    const bytes = addObjective(buildLevel(), 15);

    assert.equal(checkRetarget(bytes, 2, VEHICLE_1), null);
    assert.equal(checkRetarget(bytes, 2, PEDESTRIAN_0), "the target of the objective is a vehicle");
    assert.deepEqual(listChangedPositions(bytes, setObjectiveTarget(bytes, 2, VEHICLE_1)), [114004, 114005]);
    assert.equal(checkDelete(setObjectiveTarget(bytes, 2, VEHICLE_1), VEHICLE_1), "objective 2 points to it");
  });

  it("keeps the kind of the old target for a type with no handler", () => {
    const bytes = buildLevel();

    writeUint16(bytes, 113974, 4);

    assert.equal(checkRetarget(bytes, 0, PEDESTRIAN_1), null);
    assert.equal(checkRetarget(bytes, 0, VEHICLE_1), "the target of the objective is a pedestrian");
  });

  it("refuses a target for the types 10, 11 and 16, which name no entity", () => {
    const bytes = addObjective(buildLevel(), 11);

    assert.equal(checkRetarget(bytes, 2, PEDESTRIAN_0), "the objective has no entity as its target");
    assert.equal(checkRetarget(bytes, 1, PEDESTRIAN_0), "the objective has no entity as its target");
  });
});

/*
  Objectives: 0 kill pedestrian 0, 1 go to a place. A script of pedestrian 1 with one step of type 11 at entry 5
  (97128 + 40) makes the mission succeed.
*/
const giveSuccessScript = (bytes) => {
  writeScriptStep(bytes, 5, { type: 11 });
  writeUint16(bytes, pedestrianAt(1) + 40, 40);
  writeUint16(bytes, pedestrianAt(1) + 38, 40);

  return bytes;
};

const warningsOf = (bytes) => listObjectiveWarnings(bytes).map(({ index, category, severity, text }) => [index, category, severity, text]);

describe("listObjectiveWarnings", () => {
  it("has no warning for a kill objective and a go to a place objective that is the last one", () => {
    assert.deepEqual(listObjectiveWarnings(buildLevel()), []);
  });

  it("says that a level with no objective succeeds at once", () => {
    assert.deepEqual(listObjectiveWarnings(buildEmptyLevel()), [
      {
        index: null,
        category: "objective-none",
        severity: "warning",
        text: "the level has no objective. From the game code, the 8 entries then get the status 1 and the mission succeeds at once",
        ref: null,
      },
    ]);
  });

  it("warns when a go to a place objective is not the last one", () => {
    const bytes = moveObjective(buildLevel(), 0, 1);

    assert.deepEqual(warningsOf(bytes), [
      [0, "objective-order", "warning", "objective 1 (go to a place) is not the last objective. From the game code, the game checks it only when each earlier objective is complete, so it must be the last one"],
    ]);
  });

  it("warns about a protect objective when no script of a pedestrian has a step of type 11", () => {
    const bytes = setObjectiveType(buildLevel(), 0, 3);

    assert.deepEqual(warningsOf(bytes), [
      [0, "objective-protect", "warning", "objective 1 (protect a pedestrian) never completes by itself, and no script of a pedestrian has a step of type 11, which makes the mission succeed"],
    ]);
    assert.deepEqual(warningsOf(giveSuccessScript(bytes)), []);
  });

  it("does not count a script that has no step of type 11", () => {
    const bytes = setObjectiveType(buildLevel(), 0, 3);

    writeScriptStep(bytes, 5, { type: 9 });
    writeUint16(bytes, pedestrianAt(1) + 40, 40);
    writeUint16(bytes, pedestrianAt(1) + 38, 40);

    assert.equal(warningsOf(bytes).length, 1);
  });

  it("does not count a step of type 11 that is in no script of a pedestrian", () => {
    const bytes = setObjectiveType(buildLevel(), 0, 3);

    writeScriptStep(bytes, 5, { type: 11 });

    assert.equal(warningsOf(bytes).length, 1);
  });

  it("warns about a type with no handler", () => {
    const bytes = buildLevel();

    writeUint16(bytes, 113974, 4);

    assert.deepEqual(warningsOf(bytes), [[0, "objective-handler", "warning", "objective 1 has the type 4, which has no handler in the game code, so it never completes"]]);
  });

  it("warns about a target slot that is not in use, a missing target, a target of the wrong kind and a missing position", () => {
    const bytes = addObjective(addObjective(addObjective(buildEmptyLevel(), 2), 14), 16);

    placeList(bytes, 3, 2, [pedestrianAt(0)], [1]);
    writeUint16(bytes, 113976, linkTo(pedestrianAt(9)));
    writeUint16(bytes, 113990, linkTo(pedestrianAt(0)));

    assert.deepEqual(warningsOf(bytes), [
      [0, "objective-target", "warning", "objective 1 names pedestrian 9, a slot that is not in use. From the game code, this objective never completes"],
      [1, "objective-target", "warning", "objective 2 (destroy a vehicle) names pedestrian 0, and its type needs a vehicle"],
      [2, "objective-target", "warning", "objective 3 (go to a place) has no position"],
    ]);
    assert.deepEqual(listObjectiveWarnings(bytes)[0].ref, null);
    assert.deepEqual(listObjectiveWarnings(bytes)[1].ref, { kind: "pedestrian", index: 0 });

    writeUint16(bytes, 113990, 0);

    assert.deepEqual(warningsOf(bytes)[1], [1, "objective-target", "warning", "objective 2 (destroy a vehicle) has no target"]);
  });

  it("tells that the editor does not draw a weapon that a pedestrian carries, as an information", () => {
    const bytes = addObjective(buildEmptyLevel(), 5);

    placeList(bytes, 3, 2, [weaponAt(4), pedestrianAt(0)], [4, 1]);
    writeUint16(bytes, weaponAt(4) + 32, linkTo(pedestrianAt(0)));
    writeUint16(bytes, 113976, linkTo(weaponAt(4)));

    assert.deepEqual(warningsOf(bytes), [[0, "objective-target", "info", "objective 1 names weapon 4, which a pedestrian carries, so the editor does not draw it"]]);
  });
});

describe("checkObjectiveFindings", () => {
  it("gives each warning as a finding, with the entity of the target", () => {
    const bytes = moveObjective(buildLevel(), 0, 1);
    const [first] = checkObjectiveFindings(bytes, buildLevel());

    assert.deepEqual(first, {
      category: "objective-order",
      severity: "warning",
      text: "objective 1 (go to a place) is not the last objective. From the game code, the game checks it only when each earlier objective is complete, so it must be the last one",
      ref: null,
    });
    assert.equal(checkObjectiveFindings(bytes, buildLevel()).length, 1);
  });

  it("says when the loaded file has the problem already, and a loaded level with no objective is an information", () => {
    const loaded = setObjectiveType(buildLevel(), 0, 3);
    const empty = buildEmptyLevel();

    assert.deepEqual(checkObjectiveFindings(loaded, loaded).map(({ severity, text }) => [severity, text]), [
      ["warning", "objective 1 (protect a pedestrian) never completes by itself, and no script of a pedestrian has a step of type 11, which makes the mission succeed. The loaded file has this already."],
    ]);
    assert.deepEqual(checkObjectiveFindings(empty, empty).map(({ category, severity }) => [category, severity]), [["objective-none", "info"]]);
    assert.deepEqual(checkObjectiveFindings(empty, loaded).map(({ category, severity }) => [category, severity]), [["objective-none", "warning"]]);
    assert.doesNotMatch(checkObjectiveFindings(empty, loaded)[0].text, /loaded file/);
  });
});
