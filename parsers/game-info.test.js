import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, pedestrianAt, writeUint16 } from "../test-support/game-level.js";
import { listComputerAgentSlots, readViewLimits } from "./game-info.js";

describe("readViewLimits", () => {
  it("reads the four numbers of 2 bytes after the map number, from 113962", () => {
    const bytes = buildEmptyLevel();
    writeUint16(bytes, 113960, 1);
    [78, 42, 151, 299].forEach((value, position) => writeUint16(bytes, 113962 + position * 2, value));

    assert.deepEqual(readViewLimits(bytes), { minX: 78, minY: 42, maxX: 151, maxY: 299 });
  });
});

describe("listComputerAgentSlots", () => {
  // players and agents are the bytes 114082 and 114083. Each slot of agentSlots holds a pedestrian of group 2.
  const buildPlayers = (players, agents, agentSlots, otherSlots = []) => {
    const bytes = buildEmptyLevel();

    bytes[114082] = players;
    bytes[114083] = agents;
    [...agentSlots, ...otherSlots].forEach((slot) => { bytes[pedestrianAt(slot) + 24] = 1; });
    agentSlots.forEach((slot) => { bytes[pedestrianAt(slot) + 28] = 2; });
    otherSlots.forEach((slot) => { bytes[pedestrianAt(slot) + 28] = 4; });

    return bytes;
  };
  const range = (first, count) => Array.from({ length: count }, (_, position) => first + position);

  it("has no slot when the only player is the human player", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(1, 8, range(0, 8))), []);
    assert.deepEqual(listComputerAgentSlots(buildPlayers(0, 8, range(0, 16))), []);
  });

  it("gives each computer player the slots from 8 times its number, as many as the byte 114083 says", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(3, 4, range(0, 24))), [8, 9, 10, 11, 16, 17, 18, 19]);
    assert.deepEqual(listComputerAgentSlots(buildPlayers(2, 8, range(0, 16))), range(8, 8));
  });

  it("starts at the first pedestrian of group 2 at or after the first slot of the player", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(2, 3, [0, 11, 12, 13, 14], [8, 9, 10])), [11, 12, 13]);
  });

  it("leaves out a slot of the range that holds no pedestrian of group 2", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(2, 4, [8, 10], [9, 11])), [8, 10]);
  });

  it("has no slot for a player with no pedestrian of group 2 at or after its first slot", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(3, 8, [8, 9], [16, 17])), [8, 9]);
  });

  it("never names a slot two times when two players find the same first slot", () => {
    assert.deepEqual(listComputerAgentSlots(buildPlayers(3, 2, [20, 21, 22])), [20, 21]);
  });
});
