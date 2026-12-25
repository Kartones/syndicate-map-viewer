import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, writeUint16 } from "../test-support/game-level.js";
import { readLevelInfo, readViewLimits } from "./game-info.js";

describe("readViewLimits", () => {
  it("reads the four numbers of 2 bytes after the map number, from 113962", () => {
    const bytes = buildEmptyLevel();
    writeUint16(bytes, 113960, 1);
    [78, 42, 151, 299].forEach((value, position) => writeUint16(bytes, 113962 + position * 2, value));

    assert.deepEqual(readViewLimits(bytes), { minX: 78, minY: 42, maxX: 151, maxY: 299 });
  });
});

/*
  The setup of the computer players is at 114082. The 128 task records of 15 bytes start at 114090:
  record 0 has a kind (+7), record 1 is all zero, record 2 has the flag 64 (+6) and a kind, record 3 has only the
  count that the game changes (+4), and record 127 (115995) has a next record (+0).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  bytes.set([5, 8, 6, 1, 0, 1, 3, 9], 114082);
  bytes[114090 + 7] = 3;
  bytes[114120 + 6] = 64;
  bytes[114120 + 7] = 7;
  bytes[114135 + 4] = 9;
  writeUint16(bytes, 115995, 1);

  return bytes;
};

describe("readLevelInfo", () => {
  it("reads the 8 setup bytes from 114082 and counts the task records in use", () => {
    assert.deepEqual(readLevelInfo(buildLevel()), {
      players: 5,
      agentsPerPlayer: 8,
      decisionTurns: 6,
      bodyModifications: 1,
      givesTimeBomb: false,
      givesPersuadertron: true,
      targets: 3,
      weaponSubtype: 9,
      tasksInUse: 2,
      taskRecords: 128,
    });
  });

  it("reads zero for an empty level, where no task record is in use", () => {
    assert.deepEqual(readLevelInfo(buildEmptyLevel()), {
      players: 0,
      agentsPerPlayer: 0,
      decisionTurns: 0,
      bodyModifications: 0,
      givesTimeBomb: false,
      givesPersuadertron: false,
      targets: 0,
      weaponSubtype: 0,
      tasksInUse: 0,
      taskRecords: 128,
    });
  });

  it("counts a record whose only byte is its last one, at the end of the file", () => {
    const bytes = buildEmptyLevel();
    bytes[116009] = 1;

    assert.equal(readLevelInfo(bytes).tasksInUse, 1);
  });
});
