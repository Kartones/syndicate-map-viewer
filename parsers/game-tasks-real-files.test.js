import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { validateLevelLinks } from "./game-links.js";
import {
  addOrder,
  checkTaskFindings,
  countFreeRecords,
  createList,
  deleteList,
  describeOrder,
  listTaskLists,
  moveOrder,
  orderField,
  orderTarget,
  parseTaskRecords,
  removeOrder,
  setListPlayer,
  setOrderKind,
  setOrderValue,
  validateTaskRecords,
} from "./game-tasks.js";
import { GAME_FILE_COUNT, listGameFiles, readLevels } from "../test-support/game-files.js";

const skip = listGameFiles().length === 0 && "no GAMExx.DAT file in the data folder";
const FIRST_TASK_BYTE = 114090;
const FLAG_FORM = "0,0,0,0,0,0,64,0,0,0,0,0,0,0,0";
const ZERO_FORM = "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0";

const countBy = (values) => Object.fromEntries([...Map.groupBy(values, (value) => value)].map(([key, group]) => [key, group.length]).sort());

const rawRecord = (bytes, index) => bytes.subarray(FIRST_TASK_BYTE + index * 15, FIRST_TASK_BYTE + index * 15 + 15).join(",");

const liveRecords = (bytes) => parseTaskRecords(bytes).slice(1).filter((record) => !record.isFree);

const describeViolations = (bytes) => validateTaskRecords(bytes).map(({ type, index }) => `${type} ${index}`);

// An edit of the task records changes no byte before them, so each entity list stays as it is
const assertOnlyTasksChange = (before, after, label) => {
  assert.deepEqual(after.subarray(0, FIRST_TASK_BYTE), before.subarray(0, FIRST_TASK_BYTE), label);
  assert.deepEqual(describeViolations(after).filter((violation) => !describeViolations(before).includes(violation)), [], label);
};

describe("the task records of the level files of the game", { skip }, () => {
  const levels = skip ? [] : readLevels();

  it("reads the 60 files", () => {
    assert.equal(levels.length, GAME_FILE_COUNT);
    assert.equal(levels.every(({ bytes }) => parseTaskRecords(bytes).length === 128), true);
  });

  it("finds 234 orders in the records 1 to 127, with these kinds and second kinds", () => {
    const kinds = levels.flatMap(({ bytes }) => liveRecords(bytes).map(({ kind, secondKind }) => `${kind}.${secondKind}`));

    assert.deepEqual(countBy(kinds), {
      "0.0": 4,
      "1.12": 3,
      "1.25": 2,
      "1.3": 20,
      "1.4": 2,
      "1.9": 2,
      "10.0": 1,
      "10.4": 1,
      "2.0": 5,
      "2.25": 1,
      "3.0": 97,
      "5.0": 10,
      "6.0": 1,
      "7.0": 73,
      "7.3": 1,
      "8.0": 10,
      "9.0": 1,
    });
  });

  it("gives each order a text of the game code: no kind and no command is without a name", () => {
    const texts = levels.flatMap(({ bytes }) => liveRecords(bytes).map((record) => describeOrder(bytes, record).replace(/\d+/g, "N")));

    assert.deepEqual(countBy(texts), {
      "attack the agents of player N": 4,
      "attack the agents of player N (the human player)": 93,
      "destroy itself": 1,
      "destroy vehicle N": 2,
      "do nothing: the list stops here": 4,
      "get in vehicle N": 2,
      "go to pedestrian N": 1,
      "go to vehicle N": 1,
      "kill pedestrian N": 10,
      "leave the vehicle": 2,
      "persuade pedestrian N": 1,
      "set the adrenaline level to N": 3,
      "set the group mode to N: each agent takes its own list": 10,
      "use the time bomb": 6,
      "wait N decisions or until the squad is near": 74,
      "walk to tile N, N, level N": 20,
    });
  });

  it("has the default order 'attack the human player' in 57 files and 'wait 10' in 3", () => {
    const defaults = levels.map(({ bytes }) => describeOrder(bytes, parseTaskRecords(bytes)[0]));

    assert.deepEqual(countBy(defaults), {
      "attack the agents of player 0 (the human player)": 57,
      "wait 10 decisions or until the squad is near": 3,
    });
    assert.equal(levels.every(({ bytes }) => bytes[FIRST_TASK_BYTE + 5] === 255 && bytes[FIRST_TASK_BYTE + 6] === 0), true);
  });

  it("has 114 sound lists, for the players 1 to 4 and 255, and no player that the setup does not have", () => {
    const lists = levels.flatMap(({ bytes }) => listTaskLists(bytes).map((list) => ({ ...list, players: bytes[114082] })));

    assert.equal(lists.length, 114);
    assert.equal(lists.every(({ isSound }) => isSound), true);
    assert.deepEqual(countBy(lists.map(({ player }) => player)), { 1: 18, 2: 18, 255: 62, 3: 12, 4: 4 });
    assert.deepEqual(lists.filter(({ player, players }) => player !== 255 && player >= players), []);
    assert.deepEqual(countBy(lists.map(({ records }) => records.length)), { 1: 41, 2: 41, 3: 22, 4: 6, 5: 3, 6: 1 });
  });

  it("has one form of a free record in each file: all 0 with the flag 64 in 46 files, all 0 in 14 files", () => {
    const forms = levels.map(({ bytes }) => {
      const free = parseTaskRecords(bytes).filter(({ isFree }) => isFree).map(({ index }) => rawRecord(bytes, index));

      return [...new Set(free)].sort().join(" | ");
    });

    assert.deepEqual(countBy(forms), {
      [FLAG_FORM]: 46,
      [ZERO_FORM]: 12,
      [`${ZERO_FORM} | 1,0,0,0,0,0,0,0,0,0,0,0,0,0,0`]: 2,
    });
    assert.equal(levels.reduce((sum, { bytes }) => sum + countFreeRecords(bytes), 0), 7384);
  });

  it("follows the rules of validateTaskRecords, but for record 0 of GAME18.DAT, which names record 1 as its next record", () => {
    const violations = levels.flatMap(({ name, bytes }) => describeViolations(bytes).map((violation) => `${name} ${violation}`));

    assert.deepEqual(violations, ["GAME18.DAT default-linked 0"]);
  });

  it("names a slot in use of the kind of the order in each of the 17 orders with an entity", () => {
    const targets = levels.flatMap(({ bytes }) =>
      liveRecords(bytes)
        .filter((record) => orderField(record)?.name === "entity")
        .map((record) => {
          const target = orderTarget(bytes, record);

          return `${record.kind}.${record.kind === 1 ? record.secondKind : 0} ${target === null ? "none" : target.ref.kind}`;
        })
    );

    assert.deepEqual(countBy(targets), { "1.4 pedestrian": 1, "1.4 vehicle": 1, "1.9 vehicle": 2, "10.0 vehicle": 2, "8.0 pedestrian": 10, "9.0 pedestrian": 1 });
  });

  it("holds the position of the 20 walk orders in entity units, inside the map, at a whole level and at any place of a tile", () => {
    const walks = levels.flatMap(({ bytes, map }) =>
      liveRecords(bytes).filter(({ kind, secondKind }) => kind === 1 && secondKind === 3).map((record) => ({ ...record, map }))
    );

    assert.equal(walks.length, 20);
    assert.equal(walks.every(({ a, b, c, map }) => a < map.xSize * 256 && b < map.zSize * 256 && c <= map.ySize * 128), true);
    assert.equal(walks.every(({ c }) => c % 128 === 0), true);
    assert.equal(new Set(walks.map(({ a }) => a % 256)).size, 16);
    assert.deepEqual(countBy(walks.map(({ c }) => c / 128)), { 10: 4, 11: 2, 12: 1, 2: 11, 6: 1, 7: 1 });
  });

  it("gives these findings: the linked record 0 of GAME18.DAT and the two orders that never complete", () => {
    const findings = levels.flatMap(({ name, bytes }) => checkTaskFindings(bytes, bytes).map(({ category, severity, text }) => `${name} ${category} ${severity} ${text}`));

    assert.deepEqual(findings, [
      "GAME18.DAT tasks-loaded info the loaded file has 1 fault of the task records already: 1 default-linked",
      "GAME30.DAT task-order warning task record 25 (go to pedestrian 40): from the game code, this order never completes, and the orders after it do not run",
      "GAME40.DAT task-order warning task record 5 (go to vehicle 2): from the game code, this order never completes, and the orders after it do not run",
    ]);
  });
});

describe("edits of the task records of the level files of the game", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const withLists = levels.map((level) => ({ ...level, lists: listTaskLists(level.bytes) }));

  it("adds an order to each list and removes it again: the bytes of the file come back", () => {
    let edits = 0;

    withLists.forEach(({ name, bytes, lists }) =>
      lists.forEach(({ first }) => {
        const { bytes: added, index } = addOrder(bytes, first, "wait");

        assertOnlyTasksChange(bytes, added, `${name} list ${first}`);
        assert.deepEqual(removeOrder(added, index), bytes, `${name} list ${first}`);
        edits += 1;
      })
    );

    assert.equal(edits, 114);
  });

  it("creates a list in each file, the files with no list too, and deletes it again: the bytes come back", () => {
    levels.forEach(({ name, bytes }) => {
      const { bytes: created, index } = createList(bytes, 255, "attack");

      assertOnlyTasksChange(bytes, created, name);
      assert.equal(listTaskLists(created).length, listTaskLists(bytes).length + 1, name);
      assert.deepEqual(deleteList(created, index), bytes, name);
    });
  });

  it("moves the second order of each list up and down again: the bytes come back", () => {
    let edits = 0;

    withLists.forEach(({ name, bytes, lists }) =>
      lists.filter(({ records }) => records.length > 1).forEach(({ records }) => {
        const moved = moveOrder(bytes, records[1].index, -1);

        assertOnlyTasksChange(bytes, moved, `${name} record ${records[1].index}`);
        assert.deepEqual(moveOrder(moved, records[0].index, 1), bytes, `${name} record ${records[1].index}`);
        edits += 1;
      })
    );

    assert.equal(edits, 73);
  });

  it("removes each order of each list, one at a time, with no new fault", () => {
    let edits = 0;

    levels.forEach(({ name, bytes }) =>
      liveRecords(bytes).forEach(({ index }) => {
        const removed = removeOrder(bytes, index);

        assertOnlyTasksChange(bytes, removed, `${name} record ${index}`);
        assert.equal(liveRecords(removed).length, liveRecords(bytes).length - 1, `${name} record ${index}`);
        edits += 1;
      })
    );

    assert.equal(edits, 234);
  });

  it("deletes each list and frees its records in the form of the file", () => {
    withLists.forEach(({ name, bytes, lists }) =>
      lists.forEach(({ first, records }) => {
        const deleted = deleteList(bytes, first);
        const form = bytes.subarray(FIRST_TASK_BYTE + 15).some((byte, position) => position % 15 === 6 && byte === 64) ? FLAG_FORM : ZERO_FORM;

        assertOnlyTasksChange(bytes, deleted, `${name} list ${first}`);
        assert.deepEqual([...new Set(records.map(({ index }) => rawRecord(deleted, index)))], [form], `${name} list ${first}`);
      })
    );
  });

  it("changes each number of each order and sets it back: the bytes come back", () => {
    const NEW_VALUES = { count: 77, player: 5, mode: 1, level: 9 };
    let edits = 0;

    levels.forEach(({ name, bytes }) =>
      parseTaskRecords(bytes).filter((record) => !record.isFree && orderField(record)?.name in NEW_VALUES).forEach((record) => {
        const field = orderField(record);
        const changed = setOrderValue(bytes, record.index, NEW_VALUES[field.name]);

        assertOnlyTasksChange(bytes, changed, `${name} record ${record.index}`);
        assert.notDeepEqual(changed, bytes, `${name} record ${record.index}`);
        assert.deepEqual(setOrderValue(changed, record.index, field.value), bytes, `${name} record ${record.index}`);
        edits += 1;
      })
    );

    assert.equal(edits, 244);
  });

  it("moves each walk order one tile and back, and sets each target entity again: the bytes come back", () => {
    let edits = 0;

    levels.forEach(({ name, bytes, game }) =>
      liveRecords(bytes).forEach((record) => {
        const field = orderField(record);

        if (field?.name === "position") {
          const moved = setOrderValue(bytes, record.index, { ...field.value, tileI: field.value.tileI + 256 });

          assertOnlyTasksChange(bytes, moved, `${name} record ${record.index}`);
          assert.deepEqual(setOrderValue(moved, record.index, field.value), bytes, `${name} record ${record.index}`);
          edits += 1;
        }

        if (field?.name === "entity") {
          const other = game[`${field.value.kind}s`].find(({ index }) => index !== field.value.index);
          const changed = setOrderValue(bytes, record.index, { kind: other.kind, index: other.index });

          assertOnlyTasksChange(bytes, changed, `${name} record ${record.index}`);
          assert.deepEqual(setOrderValue(changed, record.index, field.value), bytes, `${name} record ${record.index}`);
          edits += 1;
        }
      })
    );

    assert.equal(edits, 37);
  });

  it("changes the player of each list and sets it back, and the order of record 0 and sets it back", () => {
    withLists.forEach(({ name, bytes, lists }) => {
      lists.forEach(({ first, player }) => {
        const changed = setListPlayer(bytes, first, player === 6 ? 7 : 6);

        assertOnlyTasksChange(bytes, changed, `${name} list ${first}`);
        assert.deepEqual(setListPlayer(changed, first, player), bytes, `${name} list ${first}`);
      });

      const isAttack = bytes[FIRST_TASK_BYTE + 7] === 3;
      const changed = setOrderKind(bytes, 0, isAttack ? "wait" : "attack");

      assertOnlyTasksChange(bytes, changed, name);
      assert.deepEqual(setOrderKind(changed, 0, isAttack ? "attack" : "wait"), bytes, name);
    });
  });

  it("keeps the entity lists as they are: validateLevelLinks gives the same result after a mix of edits of GAME08.DAT", () => {
    const { bytes } = levels.find(({ name }) => name === "GAME08.DAT");
    const { bytes: created, index } = createList(bytes, 1, "wait");
    const edited = moveOrder(removeOrder(addOrder(created, index, "attack").bytes, 2), 7, 1);

    assert.deepEqual(validateLevelLinks(edited), validateLevelLinks(bytes));
    assert.deepEqual(describeViolations(edited), []);
  });
});
