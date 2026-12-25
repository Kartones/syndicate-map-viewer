import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readLevels } from "../test-support/game-files.js";
import { listChangedPositions } from "../test-support/game-level.js";
import { validateLevelLinks } from "./game-links.js";
import { SETUP_FIELDS, checkSetupFindings, listPlayerAgents, readSetup, setSetupField, setSetupTargetBit } from "./game-setup.js";

const hasGameFiles = listGameFiles().length === GAME_FILE_COUNT;

const countValues = (values) =>
  Object.fromEntries([...Map.groupBy(values, (value) => value)].map(([value, group]) => [value, group.length]).sort(([a], [b]) => a - b));

// A value of each field that is inside its range and is not the stored one
const otherValue = ({ id, min, max }, stored) => {
  if (id === "targets") {
    return stored ^ 1;
  }

  return stored === max ? min : max;
};

describe("the setup of the computer players in the 60 level files", { skip: !hasGameFiles }, () => {
  const levels = hasGameFiles ? readLevels() : [];
  const setups = levels.map(({ bytes }) => readSetup(bytes));
  const players = levels.flatMap(({ name, bytes }) => listPlayerAgents(bytes).map((entry) => ({ name, ...entry })));

  it("has the values of the research table in each of the 8 bytes", () => {
    assert.deepEqual(countValues(setups.map((setup) => setup.players)), { 0: 4, 1: 8, 2: 15, 3: 9, 4: 11, 5: 9, 6: 3, 8: 1 });
    assert.deepEqual(countValues(setups.map((setup) => setup.agents)), { 0: 4, 4: 11, 6: 1, 8: 44 });
    assert.deepEqual(countValues(setups.map((setup) => setup.decisionTurns)), {
      0: 20, 2: 1, 4: 4, 5: 1, 6: 7, 8: 7, 10: 7, 12: 2, 14: 2, 15: 4, 16: 3, 20: 1, 22: 1,
    });
    assert.deepEqual(countValues(setups.map((setup) => setup.bodyModifications)), { 0: 43, 1: 13, 2: 3, 3: 1 });
    assert.deepEqual(countValues(setups.map((setup) => setup.timeBomb)), { 0: 55, 1: 5 });
    assert.deepEqual(countValues(setups.map((setup) => setup.persuadertron)), { 0: 60 });
    assert.deepEqual(countValues(setups.map((setup) => setup.targets)), {
      0: 14, 2: 19, 3: 10, 19: 1, 22: 1, 23: 3, 27: 1, 31: 5, 34: 1, 39: 1, 67: 1, 115: 1, 119: 2,
    });
    assert.deepEqual(countValues(setups.map((setup) => setup.weapon)), { 0: 38, 2: 4, 4: 5, 5: 8, 6: 1, 8: 1, 9: 3 });
  });

  it("stores the bit 8 of the target byte, which the game does not read, in 6 files, and never the bit 128", () => {
    assert.equal(setups.filter((setup) => (setup.targets & 8) !== 0).length, 6);
    assert.equal(setups.filter((setup) => (setup.targets & 128) !== 0).length, 0);
  });

  it("has 124 computer players, and 118 of them find their first agent in slot 8p", () => {
    const notInFirstSlot = players.filter(({ player, firstSlot }) => firstSlot !== player * 8);

    assert.equal(players.length, 124);
    assert.deepEqual(notInFirstSlot.map(({ name, player, firstSlot }) => `${name} ${player} ${firstSlot}`), [
      "GAME05.DAT 1 14",
      "GAME10.DAT 1 11",
      "GAME11.DAT 1 16",
      "GAME14.DAT 1 10",
      "GAME21.DAT 4 null",
      "GAME21.DAT 5 null",
    ]);
  });

  it("has the problems of the agent rule only in GAME05, GAME11 and GAME21", () => {
    const problems = players.flatMap(({ name, problems: texts }) => texts.map((text) => `${name}: ${text}`));

    assert.deepEqual(problems, [
      "GAME05.DAT: the slots 16, 17, 18, 19, 20, 21 are agents of player 1 and of player 2",
      "GAME05.DAT: the slots 16, 17, 18, 19, 20, 21 are agents of player 2 and of player 1",
      "GAME11.DAT: the first agent slot of player 1 is slot 16, which is not in its block of the slots 8 to 15",
      "GAME11.DAT: player 1 and player 2 find the same first agent slot, slot 16",
      "GAME11.DAT: player 2 and player 1 find the same first agent slot, slot 16",
      "GAME21.DAT: player 4 has no pedestrian of group 2 at or after slot 32: the search of the game code has no end check",
      "GAME21.DAT: player 5 has no pedestrian of group 2 at or after slot 40: the search of the game code has no end check",
    ]);
  });

  it("gives 938 agent slots to the computer players, 924 of them different", () => {
    const perFile = levels.map(({ bytes }) => listPlayerAgents(bytes).flatMap(({ slots }) => slots));

    assert.equal(perFile.flat().length, 938);
    assert.equal(perFile.map((slots) => new Set(slots).size).reduce((sum, size) => sum + size, 0), 924);
  });

  it("reports 2 errors and 5 warnings over the 60 files, and no value outside its range", () => {
    const findings = levels.flatMap(({ name, bytes }) => checkSetupFindings(bytes, bytes).map((entry) => ({ name, ...entry })));
    const count = (category) => findings.filter((entry) => entry.category === category).map(({ name }) => name);

    assert.deepEqual(count("setup-no-agent"), ["GAME21.DAT", "GAME21.DAT"]);
    assert.deepEqual(count("setup-agent-slots"), ["GAME05.DAT", "GAME05.DAT", "GAME11.DAT", "GAME11.DAT", "GAME11.DAT"]);
    assert.deepEqual(count("setup-range"), []);
    assert.ok(findings.every(({ text }) => text.endsWith("The loaded file has this already.")));
    assert.deepEqual(countValues(findings.map(({ severity }) => (severity === "error" ? 0 : 1))), { 0: 2, 1: 5 });
  });

  it("changes one byte for each field of each file, with no new broken link, and the old value restores the file", () => {
    levels.forEach(({ name, bytes }) => {
      const violations = validateLevelLinks(bytes).length;

      SETUP_FIELDS.forEach((field) => {
        const changed = setSetupField(bytes, field.id, otherValue(field, bytes[field.offset]));

        assert.deepEqual(listChangedPositions(bytes, changed), [field.offset], `${name} ${field.id}`);
        assert.deepEqual(setSetupField(changed, field.id, bytes[field.offset]), bytes, `${name} ${field.id}`);
      });
      assert.equal(validateLevelLinks(setSetupField(bytes, "players", 8)).length, violations, name);
    });
  });

  it("sets and clears each target bit of each file and keeps the bit 8", () => {
    levels.forEach(({ name, bytes }) => {
      [1, 2, 4, 16, 32, 64].forEach((bit) => {
        const isOn = (bytes[114088] & bit) !== 0;
        const changed = setSetupTargetBit(bytes, bit, !isOn);

        assert.deepEqual(listChangedPositions(bytes, changed), [114088], name);
        assert.equal(changed[114088] & 8, bytes[114088] & 8, name);
        assert.deepEqual(setSetupTargetBit(changed, bit, isOn), bytes, name);
      });
    });
  });
});
