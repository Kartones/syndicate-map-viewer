import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildEmptyLevel,
  objectAt,
  pedestrianAt,
  placeList,
  readUint16,
  tableEntryAt,
  vehicleAt,
  writeUint16,
} from "../../test-support/game-level.js";
import {
  describeLock,
  findEntity,
  formatLock,
  isSameRef,
  offsetPosition,
  checkCloneNear,
  describeCloneSlot,
  formatSlotUsage,
  planClone,
  planDelete,
  planMove,
} from "./entity-tools.js";

describe("offsetPosition", () => {
  it("adds the given offsets to the position of the entity and keeps the others", () => {
    const entity = { kind: "vehicle", index: 3, tileI: 1000, tileJ: 2000, tileK: 256, currentFrame: 9 };

    assert.deepEqual(offsetPosition(entity, { tileI: 32, tileJ: -64 }), { tileI: 1032, tileJ: 1936, tileK: 256 });
    assert.deepEqual(offsetPosition(entity, { tileK: -128 }), { tileI: 1000, tileJ: 2000, tileK: 128 });
  });
});

describe("isSameRef and findEntity", () => {
  const entities = [
    { kind: "pedestrian", index: 3, tileI: 1 },
    { kind: "vehicle", index: 3, tileI: 2 },
  ];

  it("compare the kind and the slot", () => {
    assert.equal(isSameRef({ kind: "vehicle", index: 3 }, entities[1]), true);
    assert.equal(isSameRef({ kind: "vehicle", index: 3 }, entities[0]), false);
    assert.equal(isSameRef({ kind: "vehicle", index: 4 }, entities[1]), false);
    assert.equal(isSameRef(null, entities[1]), false);
  });

  it("find the entity of a reference, or null", () => {
    assert.equal(findEntity(entities, { kind: "vehicle", index: 3 }), entities[1]);
    assert.equal(findEntity(entities, { kind: "object", index: 3 }), null);
    assert.equal(findEntity(entities, null), null);
  });
});

describe("formatLock", () => {
  it("names what is locked and why", () => {
    assert.equal(formatLock(null, null), "can move and be deleted");
    assert.equal(formatLock("it is inside vehicle 1", null), "move locked: it is inside vehicle 1");
    assert.equal(formatLock(null, "scenario 3 points to it"), "delete locked: scenario 3 points to it");
    assert.equal(formatLock("a", "b"), "move locked: a; delete locked: b");
  });

  it("gives the reason one time when it is the same for both", () => {
    assert.equal(formatLock("the slot is not in use", "the slot is not in use"), "locked: the slot is not in use");
  });
});

describe("describeLock", () => {
  const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
  // Tile (3, 2): pedestrian 0 (link 2) -> vehicle 1 (link 23596), at tileI 896, tileJ 640, tileK 128
  const buildLevel = () => placeList(buildEmptyLevel(), 3, 2, [pedestrianAt(0), vehicleAt(1)], [1, 2]);
  const pedestrian = { kind: "pedestrian", index: 0, tileI: 896, tileJ: 640, tileK: 128 };

  it("checks the move at the position of the entity, and the delete", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 97128 + 2, 2);

    assert.equal(describeLock(buildLevel(), MAP_SIZE, pedestrian), "can move and be deleted");
    assert.equal(describeLock(bytes, MAP_SIZE, pedestrian), "delete locked: scenario 0 points to it");
  });

  it("locks the move of an entity that is outside the map", () => {
    const atTop = { ...pedestrian, tileK: 12 * 128 };
    const outside = { ...pedestrian, tileK: 12 * 128 + 1 };

    assert.equal(describeLock(buildLevel(), MAP_SIZE, atTop), "can move and be deleted");
    assert.equal(describeLock(buildLevel(), MAP_SIZE, outside), "move locked: the position is outside the map");
  });
});

describe("planMove and planDelete", () => {
  const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
  const buildLevel = () => placeList(buildEmptyLevel(), 3, 2, [pedestrianAt(0), vehicleAt(1)], [1, 2]);
  const vehicle = { kind: "vehicle", index: 1 };

  it("give the new level bytes and no reason for an edit that the rules accept", () => {
    const bytes = buildLevel();

    const moved = planMove(bytes, MAP_SIZE, vehicle, { tileI: 300, tileJ: 400, tileK: 0 });
    const deleted = planDelete(bytes, vehicle);

    assert.equal(moved.reason, null);
    assert.deepEqual([readUint16(moved.level, 56374), readUint16(moved.level, 56376)], [300, 400]);
    assert.equal(deleted.reason, null);
    assert.equal(deleted.level[56370 + 24], 0);
  });

  it("give the same level bytes and the reason for an edit that the rules refuse", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 97128 + 2, 23596);

    assert.deepEqual(planMove(bytes, MAP_SIZE, vehicle, { tileI: 100, tileJ: 96 * 256, tileK: 0 }), {
      level: bytes,
      reason: "the position is outside the map",
    });
    assert.deepEqual(planDelete(bytes, vehicle), { level: bytes, reason: "scenario 0 points to it" });
  });
});

describe("planClone and checkCloneNear", () => {
  const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
  // Tile (3, 2): pedestrian 0 -> vehicle 1, at tileI 896, tileJ 640, tileK 128
  const buildLevel = () => placeList(buildEmptyLevel(), 3, 2, [pedestrianAt(0), vehicleAt(1)], [1, 2]);
  const pedestrian = { kind: "pedestrian", index: 0, tileI: 896, tileJ: 640, tileK: 128 };

  it("put the copy one tile along tileI, at the same altitude, and name its slot", () => {
    const bytes = buildLevel();

    const plan = planClone(bytes, MAP_SIZE, pedestrian);

    assert.equal(plan.reason, null);
    assert.deepEqual(plan.ref, { kind: "pedestrian", index: 1 });
    assert.deepEqual([4, 6, 8].map((field) => readUint16(plan.level, 32868 + field)), [1152, 640, 128]);
    assert.equal(checkCloneNear(bytes, MAP_SIZE, pedestrian), null);
  });

  it("use the next tile along tileJ when the tile along tileI is refused", () => {
    const bytes = buildLevel();
    // A first entity with a previous link makes the list of tile (4, 2) wrong
    placeList(bytes, 4, 2, [objectAt(0)], [5]);
    writeUint16(bytes, objectAt(0) + 2, 2);

    const plan = planClone(bytes, MAP_SIZE, pedestrian);

    assert.deepEqual([4, 6].map((field) => readUint16(plan.level, 32868 + field)), [896, 896]);
    assert.equal(readUint16(plan.level, tableEntryAt(3, 3)), 94);
    assert.equal(checkCloneNear(bytes, MAP_SIZE, pedestrian), null);
  });

  it("use the tile before along tileI, then along tileJ, at the last column and row of the map", () => {
    const corner = { xSize: 4, ySize: 12, zSize: 3 };
    const bytes = buildLevel();
    const blocked = buildLevel();
    placeList(blocked, 2, 2, [objectAt(0)], [5]);
    writeUint16(blocked, objectAt(0) + 2, 2);

    assert.deepEqual([4, 6].map((field) => readUint16(planClone(bytes, corner, pedestrian).level, 32868 + field)), [640, 640]);
    assert.deepEqual([4, 6].map((field) => readUint16(planClone(blocked, corner, pedestrian).level, 32868 + field)), [896, 384]);
  });

  it("give the level that came in, no slot and the first reason when no tile next to the source accepts the copy", () => {
    const bytes = buildLevel();
    const oneLevelMap = { xSize: 4, ySize: 1, zSize: 3 };
    const aboveTop = { ...pedestrian, tileK: 129 };
    writeUint16(bytes, 32776 + 36, 23596);

    assert.deepEqual(planClone(bytes, MAP_SIZE, pedestrian), { level: bytes, ref: null, reason: "it is inside vehicle 1" });
    assert.equal(checkCloneNear(bytes, MAP_SIZE, pedestrian), "it is inside vehicle 1");
    assert.equal(checkCloneNear(buildLevel(), oneLevelMap, aboveTop), "the position is outside the map");
  });
});

describe("the reason of a refused clone", () => {
  it("is the reason of the first tile, also when a later tile has a different reason", () => {
    // Pedestrian 0 on tile (3, 1). The lists of the tiles (4, 1), (3, 2) and (2, 1) start with a previous link,
    // and the tile (3, 0) is on the border of the map.
    const bytes = placeList(buildEmptyLevel(), 3, 1, [pedestrianAt(0)], [1]);
    [[4, 1, 0], [3, 2, 1], [2, 1, 2]].forEach(([column, row, slot]) => {
      placeList(bytes, column, row, [objectAt(slot)], [5]);
      writeUint16(bytes, objectAt(slot) + 2, 2);
    });
    const pedestrian = { kind: "pedestrian", index: 0, tileI: 896, tileJ: 384, tileK: 128 };
    const mapSize = { xSize: 128, ySize: 12, zSize: 96 };

    assert.equal(checkCloneNear(bytes, mapSize, pedestrian), "the entity list of the target tile has broken links");
    assert.equal(planClone(bytes, mapSize, pedestrian).reason, "the entity list of the target tile has broken links");
  });
});

describe("formatSlotUsage", () => {
  it("names the used slots and all the slots of the kind", () => {
    const bytes = placeList(buildEmptyLevel(), 3, 2, [pedestrianAt(0), pedestrianAt(5), vehicleAt(1)], [1, 1, 2]);

    assert.equal(formatSlotUsage(bytes, "pedestrian"), "pedestrians 2/256");
    assert.equal(formatSlotUsage(bytes, "vehicle"), "vehicles 1/64");
    assert.equal(formatSlotUsage(bytes, "object"), "objects 0/400");
  });
});

describe("describeCloneSlot", () => {
  // The pedestrian slots 0 to 2 and 4 to 63 are in use: slot 3 is free or in use, and slot 64 is the first free slot after the players
  const buildCrowd = (hasFreeLowSlot) => {
    const bytes = buildEmptyLevel();
    const slots = Array.from({ length: 64 }, (_, slot) => slot).filter((slot) => slot !== 3 || !hasFreeLowSlot);

    placeList(bytes, 3, 2, slots.map(pedestrianAt), slots.map(() => 1));

    return bytes;
  };
  const civilian = { kind: "pedestrian", index: 10, group: 1 };
  const agent = { kind: "pedestrian", index: 0, group: 2 };
  const laterAgent = { kind: "pedestrian", index: 9, group: 2 };

  it("says nothing for a pedestrian after the slots 0 to 7 that is not an agent: its clone skips the free slot 3", () => {
    assert.equal(describeCloneSlot(buildCrowd(true), civilian), null);
    assert.equal(describeCloneSlot(buildCrowd(false), civilian), null);
  });

  it("says that the game keeps only the squad when the clone of a pedestrian of the slots 0 to 7 goes to one of them", () => {
    assert.equal(
      describeCloneSlot(buildCrowd(true), agent),
      "A clone goes to pedestrian slot 3. From the game code, the slots 0 to 3 are the squad, and the game deletes the pedestrians of the slots 4 to 7."
    );
  });

  it("says when the clone of an agent goes to a slot above 63", () => {
    const note = "A clone goes to pedestrian slot 64. In each game file the agents are in the slots 0 to 63.";

    assert.equal(describeCloneSlot(buildCrowd(false), agent), note);
    assert.equal(describeCloneSlot(buildCrowd(true), laterAgent), note);
  });

  it("says nothing for a kind that is not a pedestrian and when no slot is free", () => {
    const full = buildEmptyLevel();
    const slots = Array.from({ length: 256 }, (_, slot) => slot);
    placeList(full, 3, 2, slots.map(pedestrianAt), slots.map(() => 1));

    assert.equal(describeCloneSlot(buildCrowd(true), { kind: "vehicle", index: 0 }), null);
    assert.equal(describeCloneSlot(full, civilian), null);
  });
});
