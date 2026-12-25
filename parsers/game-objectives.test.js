import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, listChangedPositions, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../test-support/game-level.js";
import { checkDelete } from "./game-edit.js";
import { checkRetarget, objectiveName, parseObjectives, setObjectiveTarget } from "./game-objectives.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };

/*
  The objectives start at 113974 and an entry has 14 bytes.
  Objective 0 (113974): type 2, target pedestrian 0 (link 2). Objective 1 (113988): type 16 at 5644, 12164, 256.
  Entry 2 has the type 0 and ends the list. Entry 3 (114016) has a type and names vehicle 1 (link 23596), but it is
  after the end.
  Entry 8 (114086) holds other data in the game files: here 1, 0, 2, 0.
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
      { index: 0, type: 2, name: "assassinate", target: PEDESTRIAN_0, position: null },
      { index: 1, type: 16, name: "evacuate", target: null, position: { tileI: 5644, tileJ: 12164, tileK: 256 } },
    ]);
  });

  it("lists nothing when the first entry has the type 0", () => {
    assert.deepEqual(parseObjectives(buildEmptyLevel()), []);
  });

  it("reads 7 entries at most: the entries 7 to 9 of the game files hold other data", () => {
    const bytes = buildEmptyLevel();

    for (let index = 0; index < 10; index++) {
      writeUint16(bytes, 113974 + index * 14, 11);
    }

    assert.deepEqual(parseObjectives(bytes).map(({ index }) => index), [0, 1, 2, 3, 4, 5, 6]);
  });

  it("gives no target for a link that is not the start of a slot", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974 + 2, 3);

    assert.equal(parseObjectives(bytes)[0].target, null);
  });
});

describe("objectiveName", () => {
  it("names the types of the libsyndicate documentation and gives the number of the others", () => {
    assert.deepEqual(
      [1, 2, 3, 5, 10, 11, 13, 14, 16, 15].map(objectiveName),
      ["persuade", "assassinate", "protect", "get equipment", "eliminate", "eliminate", "rescue", "use vehicle", "evacuate", "type 15"]
    );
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

  it("keeps the delete lock of an entry after the end of the list, but not of the entries 7 to 9, which are other data", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974 + 2, 0);

    assert.equal(checkDelete(bytes, VEHICLE_1), "objective 3 points to it");
    assert.equal(checkDelete(bytes, PEDESTRIAN_0), null);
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
