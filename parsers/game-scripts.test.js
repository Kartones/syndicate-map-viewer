import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildEmptyLevel,
  listChangedPositions,
  pedestrianAt,
  placeList,
  vehicleAt,
  writeScriptStep,
  writeUint16,
} from "../test-support/game-level.js";
import {
  checkWalkPoint,
  hasPosition,
  listScripts,
  readScript,
  setWalkPoint,
  stepCount,
  stepPosition,
  stepTypeName,
} from "./game-scripts.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

/*
  Pedestrian 0 has a script that starts at entry 1 (field +40 = 8) and is now at entry 3 (field +38 = 24):
  entry 1: walk to x 101, z 60, level 2 -> entry 2: use vehicle 1 (link 23596) -> entry 3: type 8 at x 103, z 62.
  Pedestrian 1 has no script.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [pedestrianAt(0), pedestrianAt(1), vehicleAt(1)], [1, 1, 2]);
  writeUint16(bytes, 32776 + 38, 24);
  writeUint16(bytes, 32776 + 40, 8);
  writeScriptStep(bytes, 1, { next: 16, x: 101, z: 60, level: 2, type: 1 });
  writeScriptStep(bytes, 2, { next: 24, link: 23596, type: 2 });
  writeScriptStep(bytes, 3, { x: 103, z: 62, level: 2, type: 8 });

  return bytes;
};

const STEPS = [
  { index: 1, type: 1, link: 0, x: 101, z: 60, level: 2 },
  { index: 2, type: 2, link: 56370, x: 0, z: 0, level: 0 },
  { index: 3, type: 8, link: 0, x: 103, z: 62, level: 2 },
];

describe("readScript", () => {
  it("reads the steps from the start field of the pedestrian, and the current step", () => {
    assert.deepEqual(readScript(buildLevel(), PEDESTRIAN_0), { start: 1, current: 3, isSound: true, steps: STEPS });
  });

  it("gives null for a pedestrian with no script and for a kind that has none", () => {
    assert.equal(readScript(buildLevel(), PEDESTRIAN_1), null);
    assert.equal(readScript(buildLevel(), { kind: "vehicle", index: 1 }), null);
  });

  it("stops at a next value that is not a multiple of 8, and says that the script is not sound", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 97128 + 2 * 8, 13);

    assert.deepEqual(readScript(bytes, PEDESTRIAN_0), { start: 1, current: 3, isSound: false, steps: STEPS.slice(0, 2) });
  });

  it("stops when a step comes again, and at a step outside the 2048 entries", () => {
    const loop = buildLevel();
    const outside = buildLevel();
    writeUint16(loop, 97128 + 3 * 8, 8);
    writeUint16(outside, 97128 + 3 * 8, 16384);

    assert.deepEqual(readScript(loop, PEDESTRIAN_0), { start: 1, current: 3, isSound: false, steps: STEPS });
    assert.deepEqual(readScript(outside, PEDESTRIAN_0), { start: 1, current: 3, isSound: false, steps: STEPS });
  });
});

describe("listScripts", () => {
  it("lists the script of each pedestrian that has one, with the pedestrian", () => {
    const scripts = listScripts(buildLevel());

    assert.deepEqual(scripts.map(({ ref }) => ref), [PEDESTRIAN_0]);
    assert.deepEqual(scripts[0].steps, STEPS);
  });
});

describe("the position of a step", () => {
  it("is the centre of a half tile: 128 units for each step of x and z, plus 64, and 128 units for each level", () => {
    assert.deepEqual(stepPosition(STEPS[0]), { tileI: 12992, tileJ: 7744, tileK: 256 });
    assert.deepEqual(stepPosition({ x: 255, z: 0, level: 12 }), { tileI: 32704, tileJ: 64, tileK: 1536 });
  });

  it("exists for the types 1 and 8 only: each such entry of the game files has a position inside the map", () => {
    assert.deepEqual(STEPS.map(hasPosition), [true, false, true]);
    assert.equal(hasPosition({ type: 9, x: 5, z: 5 }), false);
  });
});

describe("stepTypeName", () => {
  it("names the types 1, 2 and 8 from the game code, with the entity of a vehicle step", () => {
    assert.deepEqual(STEPS.map(stepTypeName), [
      "walk to a point",
      "go to vehicle 1 and use it",
      "wait until an agent is in the zone of 5 x 7 tiles from this point",
    ]);
    assert.equal(stepTypeName({ type: 2, link: 0 }), "go to a vehicle and use it");
  });

  it("names the types 3, 7, 9, 10 and 11, which have no target", () => {
    assert.deepEqual([3, 7, 9, 10, 11].map((type) => stepTypeName({ type, link: 0 })), [
      "leave the vehicle",
      "the mission fails",
      "walk around with no target",
      "the train stops and waits, and pedestrians can get in",
      "the mission succeeds at once",
    ]);
  });

  it("names the entity of the types 4 and 6", () => {
    assert.equal(stepTypeName({ type: 4, link: 56370 }), "wait until the pedestrian is on the tile of vehicle 1");
    assert.equal(stepTypeName({ type: 4, link: 0 }), "wait until the pedestrian is on the tile of the linked entity");
    assert.equal(stepTypeName({ type: 6, link: 32868 }), "go to pedestrian 1, by car if that pedestrian drives");
    assert.equal(stepTypeName({ type: 6, link: 0 }), "go to the linked pedestrian, by car if that pedestrian drives");
  });

  it("shows the count of a step of type 5, which is the raw number of its link field, and says when it ends at once", () => {
    assert.equal(stepTypeName({ type: 5, link: 32774 + 100 }), "wait for 100 game turns");
    assert.equal(stepTypeName({ type: 5, link: 32774 + 500 }), "wait for 500 game turns");
    assert.equal(stepTypeName({ type: 5, link: 32774 + 2000 }), "wait for 2000 game turns, which ends at once: the count is above 500");
    assert.equal(stepTypeName({ type: 5, link: 0 }), "wait for 0 game turns");
  });

  it("says that the game has no handler for a type outside 1 to 11", () => {
    assert.deepEqual([0, 12, 16].map((type) => stepTypeName({ type, link: 0 })), [
      "no handler in the game code",
      "no handler in the game code",
      "no handler in the game code",
    ]);
  });
});

describe("stepCount", () => {
  it("reads the count from the link field of a step, at entry offset + 2", () => {
    const bytes = buildEmptyLevel();
    writeScriptStep(bytes, 4, { link: 4000, type: 5 });
    placeList(bytes, 3, 2, [pedestrianAt(0)], [1]);
    writeUint16(bytes, 32776 + 40, 32);
    writeUint16(bytes, 32776 + 38, 32);

    assert.deepEqual(readScript(bytes, PEDESTRIAN_0).steps.map(stepCount), [4000]);
  });
});

describe("setWalkPoint", () => {
  it("writes only the two position bytes of the step", () => {
    const bytes = buildLevel();

    const changed = setWalkPoint(bytes, 1, { x: 110, z: 70 });

    assert.deepEqual(listChangedPositions(bytes, changed), [97140, 97141]);
    assert.deepEqual([changed[97140], changed[97141]], [110, 70]);
  });

  it("returns the bytes it received for the same position, and never changes them", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    assert.equal(setWalkPoint(bytes, 1, { x: 101, z: 60 }), bytes);
    setWalkPoint(bytes, 1, { x: 1, z: 2 });
    assert.deepEqual(bytes, copy);
  });

  it("throws when checkWalkPoint refuses", () => {
    assert.throws(() => setWalkPoint(buildLevel(), 3, { x: 1, z: 2 }), /Cannot move step 3: only a walk step \(type 1\) can move/);
  });
});

describe("checkWalkPoint", () => {
  it("accepts a half tile inside the map for a step of type 1", () => {
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 0, z: 0 }, MAP_SIZE), null);
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 255, z: 191 }, MAP_SIZE), null);
  });

  it("refuses a position outside the columns and the rows of the map", () => {
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 255, z: 192 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 8, z: 4 }, { xSize: 4, ySize: 2, zSize: 4 }), "the position is outside the map");
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: -1, z: 4 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 1.5, z: 4 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkWalkPoint(buildLevel(), 1, { x: 256, z: 4 }, { xSize: 200, ySize: 2, zSize: 200 }), "the position is outside the map");
  });

  it("refuses a step that is not of type 1, and an index that is not an entry", () => {
    assert.equal(checkWalkPoint(buildLevel(), 3, { x: 1, z: 2 }, MAP_SIZE), "only a walk step (type 1) can move");
    assert.equal(checkWalkPoint(buildLevel(), 2, { x: 1, z: 2 }, MAP_SIZE), "only a walk step (type 1) can move");
    assert.equal(checkWalkPoint(buildLevel(), 2048, { x: 1, z: 2 }, MAP_SIZE), "only a walk step (type 1) can move");
  });
});
