import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkDelete, cloneEntity } from "./game-edit.js";
import {
  CHECK_TASKS_LOADED,
  CHECK_TASKS_NEW,
  CHECK_TASK_ORDER,
  CHECK_TASK_TARGET,
  ORDER_MENU,
  addOrder,
  checkAddOrder,
  checkCreateList,
  checkDeleteList,
  checkMoveOrder,
  checkRemoveOrder,
  checkSetListPlayer,
  checkSetOrderKind,
  checkSetOrderValue,
  checkTaskFindings,
  countFreeRecords,
  createList,
  defaultWalkPosition,
  deleteList,
  describeOrder,
  listTaskLists,
  moveOrder,
  orderField,
  orderTarget,
  orderWarnings,
  parseTaskRecords,
  readDefaultOrder,
  removeOrder,
  setListPlayer,
  setOrderKind,
  setOrderValue,
  validateTaskRecords,
} from "./game-tasks.js";
import { buildEmptyLevel, listChangedPositions, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../test-support/game-level.js";
import { flagFreeTasks, readTaskBytes, taskAt, writeTask, writeTaskList } from "../test-support/tasks.js";

const PED_8_LINK = 32776 + 8 * 92 - 32774;
const VEHICLE_3_LINK = 56328 + 3 * 42 - 32774;
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

/*
  Record 0: attack player 0. Player 2: list 3 -> 5 -> 6 (walk, wait 50, attack player 0). Any player: list 9 (wait 10).
  Pedestrian 8 and vehicle 3 are in use, on tile (10, 20).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 10, 20, [pedestrianAt(8), vehicleAt(3)], [1, 2]);
  bytes[114082] = 3;
  writeTask(bytes, 0, { kind: 3 });
  writeTaskList(bytes, [3, 5, 6], 2, [
    { kind: 1, second: 3, a: 71 * 256 + 60, b: 40 * 256 + 52, c: 256 },
    { kind: 7, a: 50 },
    { kind: 3 },
  ]);
  writeTaskList(bytes, [9], 255, [{ kind: 7, a: 10 }]);

  return bytes;
};

const buildFlaggedLevel = () => flagFreeTasks(buildLevel());

const recordOf = (bytes, index) => parseTaskRecords(bytes)[index];

const describeAt = (bytes, index) => describeOrder(bytes, recordOf(bytes, index));

// A level with one order of the given fields in record 1, for player 255
const withOrder = (order, prepare = () => {}) => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 10, 20, [pedestrianAt(8), vehicleAt(3)], [1, 2]);
  writeTask(bytes, 0, { kind: 3 });
  writeTask(bytes, 1, order);
  prepare(bytes);

  return bytes;
};

describe("parseTaskRecords", () => {
  it("reads the 128 records of 15 bytes from offset 114090", () => {
    const bytes = buildEmptyLevel();
    const offset = 114090 + 15 * 7;

    bytes.set([9, 0, 4, 0, 0, 3, 0, 1, 3, 0x3c, 0x3b, 0x34, 0x49, 0, 1], offset);
    bytes[116009] = 2;

    const records = parseTaskRecords(bytes);

    assert.equal(records.length, 128);
    assert.deepEqual(records[7], { index: 7, next: 9, prev: 4, count: 0, player: 3, flags: 0, kind: 1, secondKind: 3, a: 15164, b: 18740, c: 256, isFree: false });
    assert.equal(records[127].c, 512);
  });

  it("names a record free when it has the flag 64 or the player 0, and never record 0", () => {
    const bytes = buildEmptyLevel();

    writeTask(bytes, 1, { player: 0, kind: 7 });
    writeTask(bytes, 2, { player: 255, flags: 64 });
    writeTask(bytes, 3, { player: 1 });
    bytes[114090 + 5] = 0;

    assert.deepEqual([0, 1, 2, 3].map((index) => recordOf(bytes, index).isFree), [false, true, true, false]);
  });
});

describe("listTaskLists and the default order", () => {
  it("gives each list from its first record, in the order of the records", () => {
    const lists = listTaskLists(buildLevel());

    assert.deepEqual(lists.map(({ first, player, isSound, records }) => ({ first, player, isSound, records: records.map(({ index }) => index) })), [
      { first: 3, player: 2, isSound: true, records: [3, 5, 6] },
      { first: 9, player: 255, isSound: true, records: [9] },
    ]);
  });

  it("does not start a list at record 0 or at a free record", () => {
    const bytes = buildLevel();

    writeTask(bytes, 12, { player: 0, kind: 7, a: 10 });
    writeTask(bytes, 13, { player: 255, flags: 64, kind: 7 });

    assert.deepEqual(listTaskLists(bytes).map(({ first }) => first), [3, 9]);
  });

  it("stops a list at a link that breaks the rules and says that it is not sound", () => {
    const loop = buildLevel();
    writeUint16(loop, taskAt(6), 5);

    const toFree = buildLevel();
    writeUint16(toFree, taskAt(6), 20);

    const wrongPrev = buildLevel();
    writeUint16(wrongPrev, taskAt(5) + 2, 9);

    const summary = (bytes) => listTaskLists(bytes).filter(({ first }) => first === 3).map(({ isSound, records }) => [isSound, records.length]);

    assert.deepEqual(summary(loop), [[false, 3]]);
    assert.deepEqual(validateTaskRecords(loop).map(({ type, index }) => `${type} ${index}`), ["loop 3", "loop 5", "next-prev 6", "loop 6"]);
    assert.deepEqual(summary(toFree), [[false, 3]]);
    assert.deepEqual(summary(wrongPrev), [[false, 1]]);
  });

  it("reads record 0 as the default order", () => {
    assert.equal(readDefaultOrder(buildLevel()).kind, 3);
    assert.equal(readDefaultOrder(buildLevel()).index, 0);
  });

  it("counts the records that an edit can take: all 0, or all 0 with the flag 64", () => {
    const bytes = buildLevel();

    assert.equal(countFreeRecords(bytes), 123);
    assert.equal(countFreeRecords(flagFreeTasks(bytes)), 123);

    writeUint16(bytes, taskAt(20), 1);

    assert.equal(countFreeRecords(bytes), 122);
  });
});

describe("describeOrder", () => {
  it("gives each order of the game code in plain words", () => {
    const texts = [
      [{ kind: 0 }, "do nothing: the list stops here"],
      [{ kind: 1, second: 3, a: 71 * 256 + 60, b: 40 * 256 + 52, c: 256 }, "walk to tile 71, 40, level 2"],
      [{ kind: 1, second: 4, a: PED_8_LINK }, "go to pedestrian 8"],
      [{ kind: 1, second: 9, a: VEHICLE_3_LINK }, "get in vehicle 3"],
      [{ kind: 1, second: 12, b: 255 }, "set the adrenaline level to 255"],
      [{ kind: 1, second: 25 }, "leave the vehicle"],
      [{ kind: 2 }, "use the time bomb"],
      [{ kind: 3, a: 0 }, "attack the agents of player 0 (the human player)"],
      [{ kind: 3, a: 4 }, "attack the agents of player 4"],
      [{ kind: 4 }, "do the objectives of the level in their order"],
      [{ kind: 5, a: 0 }, "set the group mode to 0: each agent takes its own list"],
      [{ kind: 5, a: 1 }, "set the group mode to 1: the agents work as a group"],
      [{ kind: 6 }, "destroy itself"],
      [{ kind: 7, a: 10 }, "wait 10 decisions or until the squad is near"],
      [{ kind: 8, a: PED_8_LINK }, "kill pedestrian 8"],
      [{ kind: 9, a: PED_8_LINK }, "persuade pedestrian 8"],
      [{ kind: 10, a: VEHICLE_3_LINK }, "destroy vehicle 3"],
    ];

    texts.forEach(([order, text]) => assert.equal(describeAt(withOrder(order), 1), text));
  });

  it("reads the second kind only for kind 1, like the game code", () => {
    assert.equal(describeAt(withOrder({ kind: 10, second: 4, a: VEHICLE_3_LINK }), 1), "destroy vehicle 3");
    assert.equal(describeAt(withOrder({ kind: 7, second: 3, a: 50 }), 1), "wait 50 decisions or until the squad is near");
  });

  it("names a kind and a command that the game code does not handle", () => {
    assert.equal(describeAt(withOrder({ kind: 11 }), 1), "kind 11, which the game code does not handle");
    assert.equal(describeAt(withOrder({ kind: 1, second: 7 }), 1), "command 7, which the editor does not offer");
  });

  it("says when an entity order names nothing or a place that is not a slot", () => {
    assert.equal(describeAt(withOrder({ kind: 8, a: 0 }), 1), "kill no entity");
    assert.equal(describeAt(withOrder({ kind: 8, a: 3 }), 1), "kill offset 32777");
  });
});

describe("orderWarnings", () => {
  const warningsAt = (bytes) => orderWarnings(bytes, recordOf(bytes, 1));

  it("warns that the order to go to an entity never completes", () => {
    assert.deepEqual(warningsAt(withOrder({ kind: 1, second: 4, a: PED_8_LINK })), [
      "From the game code, this order never completes, and the orders after it do not run.",
    ]);
  });

  it("warns about a time bomb order unless the setup byte at offset 114086 is not 0", () => {
    assert.deepEqual(warningsAt(withOrder({ kind: 2 })), ["No computer agent gets a time bomb: the setup byte at offset 114086 is 0."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 2 }, (bytes) => { bytes[114086] = 1; })), []);
  });

  it("warns about a self destruct order while the body modification level at offset 114085 is 0", () => {
    assert.deepEqual(warningsAt(withOrder({ kind: 6 })), ["It needs a chest modification, and the body modification level of the setup (offset 114085) is 0."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 6 }, (bytes) => { bytes[114085] = 1; })), []);
  });

  it("warns about a target that is not in use or of the wrong kind", () => {
    const unused = 32776 + 9 * 92 - 32774;

    assert.deepEqual(warningsAt(withOrder({ kind: 8, a: unused })), ["Pedestrian 9 is not in use."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 8, a: VEHICLE_3_LINK })), ["The target of this order must be a pedestrian."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 1, second: 9, a: PED_8_LINK })), ["The target of this order must be a vehicle."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 10, a: 0 })), ["The order names no entity."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 1, second: 4, a: VEHICLE_3_LINK })).length, 1);
  });

  it("warns about a kind with no handler and has no warning for a plain order", () => {
    assert.deepEqual(warningsAt(withOrder({ kind: 11 })), ["The game code has no handler for this kind."]);
    assert.deepEqual(warningsAt(withOrder({ kind: 7, a: 10 })), []);
  });

  it("warns about a list of a player that the setup does not have", () => {
    const text = "Player 3 is not a computer player of this level: the setup byte at offset 114082 gives 3 players.";

    assert.deepEqual(warningsAt(withOrder({ kind: 7, a: 10, player: 3 }, (bytes) => { bytes[114082] = 3; })), [text]);
    assert.deepEqual(warningsAt(withOrder({ kind: 7, a: 10, player: 2 }, (bytes) => { bytes[114082] = 3; })), []);
    assert.deepEqual(warningsAt(withOrder({ kind: 7, a: 10, player: 255 }, (bytes) => { bytes[114082] = 1; })), []);
  });

  it("gives the warning about the player on the first order of a list only, and never on record 0", () => {
    const bytes = buildLevel();
    bytes[114082] = 2;

    assert.deepEqual([3, 5, 6].map((index) => orderWarnings(bytes, recordOf(bytes, index)).length), [1, 0, 0]);

    writeTask(bytes, 0, { kind: 3, player: 4 });

    assert.deepEqual(orderWarnings(bytes, recordOf(bytes, 0)), []);
  });
});

describe("orderTarget and orderField", () => {
  it("gives the entity or the position that an order names", () => {
    const walk = withOrder({ kind: 1, second: 3, a: 15164, b: 18740, c: 256 });

    assert.deepEqual(orderTarget(walk, recordOf(walk, 1)), { position: { tileI: 15164, tileJ: 18740, tileK: 256 } });

    const kill = withOrder({ kind: 8, a: PED_8_LINK });

    assert.deepEqual(orderTarget(kill, recordOf(kill, 1)), { ref: { kind: "pedestrian", index: 8 } });

    const wait = withOrder({ kind: 7, a: PED_8_LINK });

    assert.equal(orderTarget(wait, recordOf(wait, 1)), null);
    assert.equal(orderTarget(withOrder({ kind: 8 }), recordOf(withOrder({ kind: 8 }), 1)), null);
  });

  it("gives no target for an entity order of a free record", () => {
    const bytes = withOrder({ kind: 8, a: PED_8_LINK, flags: 64 });

    assert.equal(orderTarget(bytes, recordOf(bytes, 1)), null);
  });

  it("names the one number of an order that an edit can change, with its range", () => {
    const fieldOf = (order) => orderField(recordOf(withOrder(order), 1));

    assert.deepEqual(fieldOf({ kind: 7, a: 50 }), { name: "count", label: "Decisions", value: 50, min: 1, max: 32767 });
    assert.deepEqual(fieldOf({ kind: 3, a: 2 }), { name: "player", label: "Player", value: 2, min: 0, max: 7 });
    assert.deepEqual(fieldOf({ kind: 5, a: 0 }), { name: "mode", label: "Mode", value: 0, min: 0, max: 1 });
    assert.deepEqual(fieldOf({ kind: 1, second: 12, b: 255 }), { name: "level", label: "Level", value: 255, min: 0, max: 255 });
    assert.deepEqual(fieldOf({ kind: 1, second: 3, a: 1, b: 2, c: 128 }), { name: "position", label: "Tile", value: { tileI: 1, tileJ: 2, tileK: 128 } });
    assert.deepEqual(fieldOf({ kind: 8, a: PED_8_LINK }), { name: "entity", label: "Target", value: { kind: "pedestrian", index: 8 }, kinds: ["pedestrian"] });
    assert.deepEqual(fieldOf({ kind: 1, second: 4, a: 0 }), { name: "entity", label: "Target", value: null, kinds: ["pedestrian", "vehicle"] });
    assert.deepEqual(fieldOf({ kind: 10 }).kinds, ["vehicle"]);
    assert.deepEqual(fieldOf({ kind: 1, second: 9 }).kinds, ["vehicle"]);
    assert.deepEqual(fieldOf({ kind: 9 }).kinds, ["pedestrian"]);
    assert.equal(fieldOf({ kind: 2 }), null);
    assert.equal(fieldOf({ kind: 11 }), null);
  });
});

describe("validateTaskRecords", () => {
  const typesOf = (bytes) => validateTaskRecords(bytes).map(({ type, index }) => `${type} ${index}`);

  it("finds nothing in a level with sound lists, with each form of a free record", () => {
    assert.deepEqual(typesOf(buildLevel()), []);
    assert.deepEqual(typesOf(buildFlaggedLevel()), []);
  });

  it("finds a next index that the record after it does not answer, in both directions", () => {
    const bytes = buildLevel();
    writeUint16(bytes, taskAt(5) + 2, 9);

    assert.deepEqual(typesOf(bytes), ["next-prev 3", "prev-next 5"]);
  });

  it("finds a link to a free record and a link outside the 128 records", () => {
    const toFree = buildLevel();
    writeUint16(toFree, taskAt(6), 20);

    const outside = buildLevel();
    writeUint16(outside, taskAt(6), 128);
    writeUint16(outside, taskAt(9) + 2, 300);

    assert.deepEqual(typesOf(toFree), ["next-free 6"]);
    assert.deepEqual(typesOf(outside), ["next-range 6", "prev-range 9"]);
  });

  it("finds a loop", () => {
    const bytes = buildEmptyLevel();

    writeTask(bytes, 0, { kind: 3 });
    writeTask(bytes, 1, { kind: 7, next: 2, prev: 2 });
    writeTask(bytes, 2, { kind: 7, next: 1, prev: 1 });

    assert.deepEqual(typesOf(bytes), ["loop 1", "loop 2"]);
  });

  it("finds a count that is not 0 and flags that are not 0 or 64", () => {
    const bytes = buildLevel();
    bytes[taskAt(5) + 4] = 1;
    bytes[taskAt(6) + 6] = 16;
    bytes[taskAt(40) + 6] = 72;

    assert.deepEqual(typesOf(bytes), ["count 5", "flags 6", "flags 40"]);
  });

  it("does not read the count or the links of a free record", () => {
    const bytes = buildLevel();
    writeTask(bytes, 20, { player: 0, next: 1, count: 3 });
    writeTask(bytes, 21, { player: 255, flags: 64, prev: 5, count: 3 });

    assert.deepEqual(typesOf(bytes), []);
  });

  it("finds record 0 inside a list, and a count or flags of record 0", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 114090, 9);
    bytes[114090 + 4] = 2;
    bytes[114090 + 6] = 64;

    assert.deepEqual(typesOf(bytes), ["default-linked 0", "count 0", "flags 0"]);

    const withPrev = buildLevel();
    writeUint16(withPrev, 114090 + 2, 9);

    assert.deepEqual(typesOf(withPrev), ["default-linked 0"]);
  });

  it("finds a list with records of two players", () => {
    const bytes = buildLevel();
    bytes[taskAt(5) + 5] = 3;

    assert.deepEqual(typesOf(bytes), ["list-player 3", "list-player 5"]);
  });
});

describe("setOrderValue", () => {
  it("writes the count of a wait order to the first number only", () => {
    const bytes = buildLevel();
    const changed = setOrderValue(bytes, 5, 200);

    assert.deepEqual(listChangedPositions(bytes, changed), [114090 + 15 * 5 + 9]);
    assert.equal(changed[114090 + 15 * 5 + 9], 200);
    assert.deepEqual(setOrderValue(changed, 5, 50), bytes);
    assert.equal(bytes[114090 + 15 * 5 + 9], 50);
  });

  it("returns the same bytes when the value is the value of the file", () => {
    const bytes = buildLevel();

    assert.equal(setOrderValue(bytes, 5, 50), bytes);
  });

  it("writes a count of two bytes, the target player, the group mode and the adrenaline level", () => {
    const wait = setOrderValue(buildLevel(), 9, 4000);

    assert.deepEqual(readTaskBytes(wait, 9), [0, 0, 0, 0, 0, 255, 0, 7, 0, 0xa0, 0x0f, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(setOrderValue(buildLevel(), 6, 4), 6), [0, 0, 5, 0, 0, 2, 0, 3, 0, 4, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(setOrderValue(withOrder({ kind: 5 }), 1, 1), 1), [0, 0, 0, 0, 0, 255, 0, 5, 0, 1, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(setOrderValue(withOrder({ kind: 1, second: 12, b: 255 }), 1, 100), 1), [0, 0, 0, 0, 0, 255, 0, 1, 12, 0, 0, 100, 0, 0, 0]);
  });

  it("refuses a number outside the range of its meaning", () => {
    const bytes = buildLevel();

    assert.equal(checkSetOrderValue(bytes, 5, 0), "the decisions must be a whole number from 1 to 32767");
    assert.equal(checkSetOrderValue(bytes, 5, 32768), "the decisions must be a whole number from 1 to 32767");
    assert.equal(checkSetOrderValue(bytes, 5, 1.5), "the decisions must be a whole number from 1 to 32767");
    assert.equal(checkSetOrderValue(bytes, 5, 1), null);
    assert.equal(checkSetOrderValue(bytes, 5, 32767), null);
    assert.equal(checkSetOrderValue(bytes, 6, 8), "the player must be a whole number from 0 to 7");
    assert.equal(checkSetOrderValue(bytes, 6, 7), null);
    assert.equal(checkSetOrderValue(bytes, 6, -1), "the player must be a whole number from 0 to 7");
    assert.equal(checkSetOrderValue(withOrder({ kind: 5 }), 1, 2), "the mode must be a whole number from 0 to 1");
    assert.equal(checkSetOrderValue(withOrder({ kind: 1, second: 12 }), 1, 256), "the level must be a whole number from 0 to 255");
    assert.throws(() => setOrderValue(bytes, 5, 0), /Cannot change task record 5: the decisions must be/);
  });

  it("writes the position of a walk order in entity units to the three numbers", () => {
    const bytes = buildLevel();
    const changed = setOrderValue(bytes, 3, { tileI: 0x1234, tileJ: 0x2345, tileK: 0x0380 });

    assert.deepEqual(readTaskBytes(changed, 3), [5, 0, 0, 0, 0, 2, 0, 1, 3, 0x34, 0x12, 0x45, 0x23, 0x80, 0x03]);
    assert.deepEqual(setOrderValue(changed, 3, { tileI: 71 * 256 + 60, tileJ: 40 * 256 + 52, tileK: 256 }), bytes);
  });

  it("refuses a position outside the map, and accepts the top of the highest level", () => {
    const bytes = buildLevel();
    const check = (position) => checkSetOrderValue(bytes, 3, position, MAP_SIZE);

    assert.equal(check({ tileI: 128 * 256, tileJ: 0, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 0, tileJ: 96 * 256, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 0, tileJ: 0, tileK: 12 * 128 + 1 }), "the position is outside the map");
    assert.equal(check({ tileI: -1, tileJ: 0, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 0.5, tileJ: 0, tileK: 0 }), "the position is outside the map");
    assert.equal(check({ tileI: 128 * 256 - 1, tileJ: 96 * 256 - 1, tileK: 12 * 128 }), null);
    assert.equal(check(7), "the position is outside the map");
  });

  it("writes the link of the target entity, with a check of its kind", () => {
    const bytes = withOrder({ kind: 10, a: 0 });
    const changed = setOrderValue(bytes, 1, { kind: "vehicle", index: 3 });

    assert.deepEqual(listChangedPositions(bytes, changed), [114090 + 15 + 9, 114090 + 15 + 10]);
    assert.equal(changed[114090 + 15 + 9] | (changed[114090 + 15 + 10] << 8), 56328 + 3 * 42 - 32774);
    assert.equal(checkSetOrderValue(bytes, 1, { kind: "pedestrian", index: 8 }), "the target of this order must be a vehicle");
    assert.equal(checkSetOrderValue(bytes, 1, { kind: "vehicle", index: 4 }), "the slot is not in use");
    assert.equal(checkSetOrderValue(bytes, 1, null), "select an entity with the Entities tool first");
    assert.equal(checkSetOrderValue(changed, 1, { kind: "vehicle", index: 3 }), "it is the target already");
  });

  it("takes a pedestrian for kill and persuade, a vehicle for get in, and each of the two for go to", () => {
    const pedestrian = { kind: "pedestrian", index: 8 };
    const vehicle = { kind: "vehicle", index: 3 };
    const check = (order, ref) => checkSetOrderValue(withOrder(order), 1, ref);

    assert.equal(check({ kind: 8 }, pedestrian), null);
    assert.equal(check({ kind: 8 }, vehicle), "the target of this order must be a pedestrian");
    assert.equal(check({ kind: 9 }, pedestrian), null);
    assert.equal(check({ kind: 9 }, vehicle), "the target of this order must be a pedestrian");
    assert.equal(check({ kind: 1, second: 9 }, vehicle), null);
    assert.equal(check({ kind: 1, second: 9 }, pedestrian), "the target of this order must be a vehicle");
    assert.equal(check({ kind: 1, second: 4 }, vehicle), null);
    assert.equal(check({ kind: 1, second: 4 }, pedestrian), null);
    assert.equal(check({ kind: 1, second: 4 }, { kind: "object", index: 0 }), "the target of this order must be a pedestrian or a vehicle");
  });

  it("refuses a record that is free, outside the records, or an order with no number", () => {
    const bytes = buildLevel();

    assert.equal(checkSetOrderValue(bytes, 20, 5), "the record is free");
    assert.equal(checkSetOrderValue(bytes, 128, 5), "it is not a task record");
    assert.equal(checkSetOrderValue(bytes, -1, 5), "it is not a task record");
    assert.equal(checkSetOrderValue(withOrder({ kind: 2 }), 1, 5), "this order has no number to change");
  });

  it("changes the number of record 0", () => {
    const changed = setOrderValue(buildLevel(), 0, 3);

    assert.deepEqual(readTaskBytes(changed, 0), [0, 0, 0, 0, 0, 255, 0, 3, 0, 3, 0, 0, 0, 0, 0]);
  });
});

describe("setListPlayer", () => {
  it("writes the player of each record of the list, and nothing else", () => {
    const bytes = buildLevel();
    const changed = setListPlayer(bytes, 3, 255);

    assert.deepEqual(listChangedPositions(bytes, changed), [3, 5, 6].map((index) => 114090 + 15 * index + 5));
    assert.deepEqual([3, 5, 6].map((index) => changed[114090 + 15 * index + 5]), [255, 255, 255]);
    assert.deepEqual(setListPlayer(changed, 3, 2), bytes);
    assert.equal(setListPlayer(bytes, 3, 2), bytes);
  });

  it("accepts the players 1 to 7 and 255 only, for the first record of a sound list", () => {
    const bytes = buildLevel();

    assert.equal(checkSetListPlayer(bytes, 3, 0), "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.equal(checkSetListPlayer(bytes, 3, 8), "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.equal(checkSetListPlayer(bytes, 3, 254), "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.equal(checkSetListPlayer(bytes, 3, 1), null);
    assert.equal(checkSetListPlayer(bytes, 3, 7), null);
    assert.equal(checkSetListPlayer(bytes, 5, 1), "it is not the first record of a list");
    assert.equal(checkSetListPlayer(bytes, 0, 1), "it is not the first record of a list");
    assert.equal(checkSetListPlayer(bytes, 20, 1), "the record is free");

    writeUint16(bytes, taskAt(6), 20);

    assert.equal(checkSetListPlayer(bytes, 3, 1), "the list of this record has broken links");
  });
});

describe("addOrder", () => {
  it("writes the order to the lowest free record and links it after the last record of the list", () => {
    const bytes = buildLevel();
    const { bytes: added, index } = addOrder(bytes, 3, "wait");

    assert.equal(index, 1);
    assert.deepEqual(readTaskBytes(added, 1), [0, 0, 6, 0, 0, 2, 0, 7, 0, 10, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(added, 6), [1, 0, 5, 0, 0, 2, 0, 3, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(validateTaskRecords(added), []);
    assert.equal(listChangedPositions(bytes, added).every((position) => position >= 114090 + 15 && position < 114090 + 15 * 7), true);
  });

  it("clears the flag 64 of the record that it takes", () => {
    const bytes = buildFlaggedLevel();
    const { bytes: added, index } = addOrder(bytes, 9, "attack");

    assert.equal(index, 1);
    assert.deepEqual(readTaskBytes(added, 1), [0, 0, 9, 0, 0, 255, 0, 3, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(validateTaskRecords(added), []);
  });

  it("does not take a record with the player 0 that is not all 0", () => {
    const bytes = buildLevel();
    writeUint16(bytes, taskAt(1), 4);

    assert.equal(addOrder(bytes, 9, "wait").index, 2);
  });

  it("writes the two bytes of each kind of the menu", () => {
    const position = { tileI: 300, tileJ: 400, tileK: 128 };
    const ref = (kind) => (kind === "vehicle" ? { kind, index: 3 } : { kind, index: 8 });
    const kindBytes = ORDER_MENU.map(({ id }) => {
      const kinds = orderFieldKinds(id);
      const { bytes, index } = addOrder(buildLevel(), 9, id, { position, ref: kinds === null ? null : ref(kinds[0]) });

      return [id, ...readTaskBytes(bytes, index).slice(7)];
    });

    assert.deepEqual(kindBytes, [
      ["walk", 1, 3, 0x2c, 1, 0x90, 1, 128, 0],
      ["enter-vehicle", 1, 9, VEHICLE_3_LINK & 255, VEHICLE_3_LINK >> 8, 0, 0, 0, 0],
      ["leave-vehicle", 1, 25, 0, 0, 0, 0, 0, 0],
      ["adrenaline", 1, 12, 0, 0, 255, 0, 0, 0],
      ["time-bomb", 2, 0, 0, 0, 0, 0, 0, 0],
      ["attack", 3, 0, 0, 0, 0, 0, 0, 0],
      ["objectives", 4, 0, 0, 0, 0, 0, 0, 0],
      ["group-mode", 5, 0, 0, 0, 0, 0, 0, 0],
      ["self-destruct", 6, 0, 0, 0, 0, 0, 0, 0],
      ["wait", 7, 0, 10, 0, 0, 0, 0, 0],
      ["kill", 8, 0, PED_8_LINK & 255, PED_8_LINK >> 8, 0, 0, 0, 0],
      ["persuade", 9, 0, PED_8_LINK & 255, PED_8_LINK >> 8, 0, 0, 0, 0],
      ["destroy", 10, 0, VEHICLE_3_LINK & 255, VEHICLE_3_LINK >> 8, 0, 0, 0, 0],
      ["stop", 0, 0, 0, 0, 0, 0, 0, 0],
    ]);
  });

  it("does not offer the order to go to an entity, which never completes", () => {
    assert.equal(ORDER_MENU.some(({ id }) => id === "go-to-entity"), false);
    assert.equal(checkAddOrder(buildLevel(), 9, "go-to-entity"), "the editor does not offer this order");
    assert.equal(checkAddOrder(buildLevel(), 9, "dance"), "the editor does not offer this order");
  });

  it("refuses an entity order without a fitting entity and a walk order without a position", () => {
    const bytes = buildLevel();

    assert.equal(checkAddOrder(bytes, 9, "kill"), "select an entity with the Entities tool first");
    assert.equal(checkAddOrder(bytes, 9, "kill", { ref: { kind: "vehicle", index: 3 } }), "the target of this order must be a pedestrian");
    assert.equal(checkAddOrder(bytes, 9, "kill", { ref: { kind: "pedestrian", index: 8 } }), null);
    assert.equal(checkAddOrder(bytes, 9, "walk"), "the order needs a position: this player has no agent, so select an entity to start the walk there");
    assert.equal(checkAddOrder(bytes, 9, "walk", { position: { tileI: 70000, tileJ: 0, tileK: 0 } }), "the position is outside the map");
  });

  it("refuses when no record is free, and for a record that is not the first of a sound list", () => {
    const full = buildLevel();

    for (let index = 1; index < 128; index += 1) {
      if (full[taskAt(index) + 5] === 0) {
        writeTask(full, index, { player: 1, kind: 7, a: 10 });
      }
    }

    assert.equal(checkAddOrder(full, 9, "wait"), "no free task record: 127 of 127 in use");
    assert.equal(checkAddOrder(buildLevel(), 5, "wait"), "it is not the first record of a list");
    assert.throws(() => addOrder(buildLevel(), 5, "wait"), /Cannot add an order to the list at task record 5: it is not the first record of a list/);
  });
});

describe("removeOrder", () => {
  it("is the inverse of addOrder, for each form of a free record", () => {
    [buildLevel(), buildFlaggedLevel()].forEach((bytes) => {
      const { bytes: added, index } = addOrder(bytes, 3, "wait");

      assert.deepEqual(removeOrder(added, index), bytes);
    });
  });

  it("links the records around a middle record and frees it in the form of the file", () => {
    const plain = removeOrder(buildLevel(), 5);

    assert.deepEqual(readTaskBytes(plain, 5), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(plain, 3).slice(0, 4), [6, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(plain, 6).slice(0, 4), [0, 0, 3, 0]);
    assert.deepEqual(validateTaskRecords(plain), []);

    const flagged = removeOrder(buildFlaggedLevel(), 5);

    assert.deepEqual(readTaskBytes(flagged, 5), [0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("makes the second record the first one when the first record goes", () => {
    const removed = removeOrder(buildLevel(), 3);

    assert.deepEqual(listTaskLists(removed).map(({ first, records }) => [first, records.length]), [[5, 2], [9, 1]]);
    assert.deepEqual(readTaskBytes(removed, 5).slice(0, 4), [6, 0, 0, 0]);
    assert.deepEqual(validateTaskRecords(removed), []);
  });

  it("removes the last record of a list, and the only record of a list", () => {
    const removed = removeOrder(buildLevel(), 6);

    assert.deepEqual(readTaskBytes(removed, 5).slice(0, 4), [0, 0, 3, 0]);
    assert.deepEqual(listTaskLists(removeOrder(buildLevel(), 9)).map(({ first }) => first), [3]);
  });

  it("refuses record 0, a free record and a record of a list with broken links", () => {
    const bytes = buildLevel();

    assert.equal(checkRemoveOrder(bytes, 0), "record 0 is the default order");
    assert.equal(checkRemoveOrder(bytes, 20), "the record is free");
    assert.equal(checkRemoveOrder(bytes, 5), null);

    writeUint16(bytes, taskAt(5) + 2, 9);

    assert.equal(checkRemoveOrder(bytes, 6), "the list of this record has broken links");
    assert.throws(() => removeOrder(bytes, 6), /Cannot remove task record 6/);
  });
});

describe("createList and deleteList", () => {
  it("creates a list of one order in the lowest free record, with no previous record", () => {
    const bytes = buildLevel();
    const { bytes: created, index } = createList(bytes, 4, "wait");

    assert.equal(index, 1);
    assert.deepEqual(readTaskBytes(created, 1), [0, 0, 0, 0, 0, 4, 0, 7, 0, 10, 0, 0, 0, 0, 0]);
    assert.deepEqual(listTaskLists(created).map(({ first, player }) => [first, player]), [[1, 4], [3, 2], [9, 255]]);
    assert.deepEqual(deleteList(created, 1), bytes);
  });

  it("is undone by deleteList in a file with the flag 64 too", () => {
    const bytes = buildFlaggedLevel();
    const { bytes: created, index } = createList(bytes, 255, "attack");

    assert.deepEqual(deleteList(created, index), bytes);
  });

  it("refuses a player that is not 1 to 7 or 255, and an order that needs what the call does not give", () => {
    const bytes = buildLevel();

    assert.equal(checkCreateList(bytes, 0, "wait"), "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.equal(checkCreateList(bytes, 9, "wait"), "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.equal(checkCreateList(bytes, 255, "destroy"), "select an entity with the Entities tool first");
    assert.equal(checkCreateList(bytes, 255, "wait"), null);
    assert.throws(() => createList(bytes, 0, "wait"), /Cannot create a list/);
  });

  it("frees each record of a deleted list in the form of the file, and changes no other record", () => {
    const bytes = buildFlaggedLevel();
    const deleted = deleteList(bytes, 3);

    assert.deepEqual([3, 5, 6].map((index) => readTaskBytes(deleted, index)), Array(3).fill([0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0, 0]));
    assert.deepEqual(readTaskBytes(deleted, 9), readTaskBytes(bytes, 9));
    assert.deepEqual(validateTaskRecords(deleted), []);
    assert.equal(countFreeRecords(deleted), 126);
  });

  it("refuses to delete from a record that is not the first of a sound list", () => {
    const bytes = buildLevel();

    assert.equal(checkDeleteList(bytes, 5), "it is not the first record of a list");
    assert.equal(checkDeleteList(bytes, 0), "it is not the first record of a list");
    assert.equal(checkDeleteList(bytes, 3), null);
    assert.throws(() => deleteList(bytes, 5), /Cannot delete the list at task record 5/);
  });
});

describe("moveOrder", () => {
  it("swaps the order with the one before it: the kind and the numbers move, the links stay", () => {
    const bytes = buildLevel();
    const moved = moveOrder(bytes, 5, -1);

    assert.deepEqual(readTaskBytes(moved, 3), [5, 0, 0, 0, 0, 2, 0, 7, 0, 50, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(moved, 5), [6, 0, 3, 0, 0, 2, 0, 1, 3, 0x3c, 0x47, 0x34, 0x28, 0, 1]);
    assert.deepEqual(validateTaskRecords(moved), []);
    assert.deepEqual(moveOrder(moved, 3, 1), bytes);
  });

  it("moves an order down", () => {
    const moved = moveOrder(buildLevel(), 5, 1);

    assert.deepEqual(listTaskLists(moved)[0].records.map(({ kind }) => kind), [1, 3, 7]);
  });

  it("refuses to move the first order up, the last order down, record 0 and a direction that is not one step", () => {
    const bytes = buildLevel();

    assert.equal(checkMoveOrder(bytes, 3, -1), "it is the first order of its list");
    assert.equal(checkMoveOrder(bytes, 6, 1), "it is the last order of its list");
    assert.equal(checkMoveOrder(bytes, 0, 1), "record 0 is the default order");
    assert.equal(checkMoveOrder(bytes, 5, 2), "an order moves one place up or down");
    assert.equal(checkMoveOrder(bytes, 20, 1), "the record is free");
    assert.throws(() => moveOrder(bytes, 3, -1), /Cannot move task record 3/);
  });
});

describe("setOrderKind", () => {
  it("writes the kind, the second kind and the numbers of record 0, and keeps its player and its links", () => {
    const bytes = buildLevel();
    const changed = setOrderKind(bytes, 0, "wait");

    assert.deepEqual(readTaskBytes(changed, 0), [0, 0, 0, 0, 0, 255, 0, 7, 0, 10, 0, 0, 0, 0, 0]);
    assert.deepEqual(setOrderKind(changed, 0, "attack"), bytes);
    assert.equal(setOrderKind(bytes, 0, "attack"), bytes);
  });

  it("changes the kind of an order of a list and clears the numbers of the old kind", () => {
    const changed = setOrderKind(buildLevel(), 3, "leave-vehicle");

    assert.deepEqual(readTaskBytes(changed, 3), [5, 0, 0, 0, 0, 2, 0, 1, 25, 0, 0, 0, 0, 0, 0]);
  });

  it("refuses a free record, a kind that is not in the menu and an entity order with no entity", () => {
    const bytes = buildLevel();

    assert.equal(checkSetOrderKind(bytes, 20, "wait"), "the record is free");
    assert.equal(checkSetOrderKind(bytes, 0, "go-to-entity"), "the editor does not offer this order");
    assert.equal(checkSetOrderKind(bytes, 0, "kill"), "select an entity with the Entities tool first");
    assert.equal(checkSetOrderKind(bytes, 0, "kill", { ref: { kind: "pedestrian", index: 8 } }), null);
  });
});

describe("defaultWalkPosition", () => {
  it("is the position of the first agent at or after the slot 8p of the player, and of player 1 for the player 255", () => {
    const bytes = buildEmptyLevel();

    placeList(bytes, 30, 40, [pedestrianAt(17)], [1]);
    placeList(bytes, 50, 60, [pedestrianAt(9)], [1]);
    placeList(bytes, 70, 80, [pedestrianAt(2)], [1]);
    bytes[pedestrianAt(17) + 28] = 2;
    bytes[pedestrianAt(9) + 28] = 2;
    bytes[pedestrianAt(2) + 28] = 2;

    assert.deepEqual(defaultWalkPosition(bytes, 2), { tileI: 30 * 256 + 128, tileJ: 40 * 256 + 128, tileK: 128 });
    assert.deepEqual(defaultWalkPosition(bytes, 255), { tileI: 50 * 256 + 128, tileJ: 60 * 256 + 128, tileK: 128 });
    assert.equal(defaultWalkPosition(bytes, 3), null);
  });

  it("does not take a pedestrian of a different group or a slot that is not in use", () => {
    const bytes = buildEmptyLevel();

    placeList(bytes, 30, 40, [pedestrianAt(8)], [1]);
    bytes[pedestrianAt(8) + 28] = 1;
    bytes[pedestrianAt(9) + 28] = 2;

    assert.equal(defaultWalkPosition(bytes, 1), null);
  });
});

describe("checkTaskFindings", () => {
  const summary = (bytes, loaded = bytes) => checkTaskFindings(bytes, loaded).map(({ category, severity, text }) => `${category} | ${severity} | ${text}`);

  it("finds nothing in a level with sound lists and plain orders", () => {
    assert.deepEqual(summary(buildLevel()), []);
  });

  it("reports a fault that the loaded file does not have as an error", () => {
    const loaded = buildLevel();
    const bytes = buildLevel();
    bytes[taskAt(5) + 4] = 1;

    assert.deepEqual(summary(bytes, loaded), [`${CHECK_TASKS_NEW} | error | new fault of the task records (count) at task record 5`]);
    assert.equal(CHECK_TASKS_NEW, "tasks-new");
  });

  it("reports the faults of the loaded file in one information line", () => {
    const bytes = buildLevel();
    bytes[taskAt(5) + 4] = 1;
    writeUint16(bytes, 114090, 9);

    assert.deepEqual(summary(bytes), [`${CHECK_TASKS_LOADED} | info | the loaded file has 2 faults of the task records already: 1 default-linked, 1 count`]);
    assert.equal(CHECK_TASKS_LOADED, "tasks-loaded");
  });

  it("warns about an order with a target that is not in use, with the target as the entity of the line", () => {
    const bytes = withOrder({ kind: 8, a: 32776 + 9 * 92 - 32774 });
    const [found] = checkTaskFindings(bytes, bytes);

    assert.deepEqual(found, {
      category: CHECK_TASK_TARGET,
      severity: "warning",
      text: "task record 1 (kill pedestrian 9): pedestrian 9 is not in use",
      ref: null,
    });
    assert.equal(CHECK_TASK_TARGET, "task-target");
  });

  it("warns about each order that the game code cannot complete or run", () => {
    const bytes = buildLevel();
    writeTaskList(bytes, [10, 11, 12], 255, [{ kind: 2 }, { kind: 6 }, { kind: 1, second: 4, a: PED_8_LINK }]);

    assert.deepEqual(summary(bytes), [
      `${CHECK_TASK_ORDER} | warning | task record 10 (use the time bomb): no computer agent gets a time bomb: the setup byte at offset 114086 is 0`,
      `${CHECK_TASK_ORDER} | warning | task record 11 (destroy itself): it needs a chest modification, and the body modification level of the setup (offset 114085) is 0`,
      `${CHECK_TASK_ORDER} | warning | task record 12 (go to pedestrian 8): from the game code, this order never completes, and the orders after it do not run`,
    ]);
    assert.equal(CHECK_TASK_ORDER, "task-order");
    assert.deepEqual(checkTaskFindings(bytes, bytes)[2].ref, { kind: "pedestrian", index: 8 });
  });

  it("checks record 0 too, and no free record", () => {
    const bytes = buildLevel();
    writeTask(bytes, 0, { kind: 2 });
    writeTask(bytes, 30, { kind: 2, player: 0 });

    assert.deepEqual(summary(bytes).length, 1);
    assert.match(summary(bytes)[0], /task record 0 \(use the time bomb\)/);
  });
});

describe("the task records and the edits of an entity", () => {
  it("refuses the delete of an entity that an order names", () => {
    const bytes = withOrder({ kind: 8, a: PED_8_LINK });

    assert.equal(checkDelete(bytes, { kind: "pedestrian", index: 8 }), "task record 1 points to it");
  });

  it("leaves the task records as they are when the named entity is cloned", () => {
    const bytes = withOrder({ kind: 8, a: PED_8_LINK });
    const { bytes: cloned } = cloneEntity(bytes, { kind: "pedestrian", index: 8 }, { tileI: 11 * 256 + 128, tileJ: 20 * 256 + 128, tileK: 128 }, MAP_SIZE);

    assert.deepEqual(cloned.subarray(114090), bytes.subarray(114090));
    assert.equal(listChangedPositions(bytes, cloned).length > 0, true);
  });
});

function orderFieldKinds(id) {
  const kinds = { "enter-vehicle": ["vehicle"], kill: ["pedestrian"], persuade: ["pedestrian"], destroy: ["vehicle"] };

  return kinds[id] ?? null;
}

describe("a blank record that a live record names as its next record", () => {
  // Record 9 is a list of its own and names record 1, which is all 0
  const buildStaleLevel = () => {
    const bytes = buildLevel();

    writeTask(bytes, 9, { player: 255, kind: 7, a: 10, next: 1 });

    return bytes;
  };

  const faults = (bytes) => validateTaskRecords(bytes).map(({ type, index }) => `${type} ${index}`);

  it("is not taken for a new list or a new order, so no fault is added", () => {
    const created = createList(buildStaleLevel(), 1, "stop");
    const added = addOrder(buildStaleLevel(), 3, "stop");

    assert.deepEqual([created.index, added.index], [2, 2]);
    assert.deepEqual(faults(buildStaleLevel()), ["next-free 9"]);
    assert.deepEqual([faults(created.bytes), faults(added.bytes)], [["next-free 9"], ["next-free 9"]]);
  });

  it("is not in the number of free records", () => {
    assert.deepEqual([countFreeRecords(buildLevel()), countFreeRecords(buildStaleLevel())], [123, 122]);
  });
});
