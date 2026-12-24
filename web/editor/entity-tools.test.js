import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../../parsers/game-test-support.js";
import {
  describeLock,
  dragOffset,
  findEntity,
  formatLock,
  isSameRef,
  offsetPosition,
  planDelete,
  planMove,
} from "./entity-tools.js";

describe("dragOffset", () => {
  it("turns one tile step on the screen (32 right, 16 down) into 256 units of tileI", () => {
    assert.deepEqual(dragOffset({ x: 32, y: -16 }), { tileI: 256, tileJ: 0 });
  });

  it("turns 32 left, 16 down into 256 units of tileJ", () => {
    assert.deepEqual(dragOffset({ x: -32, y: -16 }), { tileI: 0, tileJ: 256 });
  });

  it("turns a move to the right into more tileI and less tileJ, and a move up into less of both", () => {
    assert.deepEqual(dragOffset({ x: 8, y: 0 }), { tileI: 32, tileJ: -32 });
    assert.deepEqual(dragOffset({ x: 0, y: 16 }), { tileI: -128, tileJ: -128 });
  });

  it("gives whole units", () => {
    assert.deepEqual(dragOffset({ x: 0.3, y: 0 }), { tileI: 1, tileJ: -1 });
    assert.deepEqual(dragOffset({ x: 0, y: 0 }), { tileI: 0, tileJ: 0 });
  });
});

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
    const outside = { ...pedestrian, tileK: 12 * 128 };

    assert.equal(describeLock(buildLevel(), MAP_SIZE, outside), "move locked: the position is outside the map");
  });
});

describe("planMove and planDelete", () => {
  const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
  const buildLevel = () => placeList(buildEmptyLevel(), 3, 2, [pedestrianAt(0), vehicleAt(1)], [1, 2]);
  const vehicle = { kind: "vehicle", index: 1 };

  it("give the new level bytes and no reason for an edit that the rules accept", () => {
    const bytes = buildLevel();

    const moved = planMove(bytes, MAP_SIZE, vehicle, { tileI: 100, tileJ: 200, tileK: 0 });
    const deleted = planDelete(bytes, vehicle);

    assert.equal(moved.reason, null);
    assert.deepEqual([moved.level[56374], moved.level[56376]], [100, 200]);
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
