import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { listChangedPositions } from "../test-support/game-level.js";
import { buildSetupLevel, range } from "../test-support/game-setup.js";
import {
  CHECK_SETUP_AGENT_SLOTS,
  CHECK_SETUP_NO_AGENT,
  CHECK_SETUP_RANGE,
  FIRST_WEAPON_SUBTYPES,
  SETUP_FIELDS,
  TARGET_BITS,
  checkSetupField,
  checkSetupFindings,
  checkSetupTargetBit,
  listPlayerAgents,
  readSetup,
  setSetupField,
  setSetupTargetBit,
} from "./game-setup.js";

const SETUP = [5, 8, 6, 1, 0, 1, 27, 9];

describe("readSetup", () => {
  it("reads the 8 bytes from 114082 as numbers", () => {
    assert.deepEqual(readSetup(buildSetupLevel(SETUP)), {
      players: 5,
      agents: 8,
      decisionTurns: 6,
      bodyModifications: 1,
      timeBomb: 0,
      persuadertron: 1,
      targets: 27,
      weapon: 9,
    });
  });

  it("describes each field with its file offset and its range", () => {
    assert.deepEqual(
      SETUP_FIELDS.map(({ id, offset, min, max }) => [id, offset, min, max]),
      [
        ["players", 114082, 0, 8],
        ["agents", 114083, 0, 8],
        ["decisionTurns", 114084, 0, 255],
        ["bodyModifications", 114085, 0, 3],
        ["timeBomb", 114086, 0, 1],
        ["persuadertron", 114087, 0, 1],
        ["targets", 114088, 0, 255],
        ["weapon", 114089, 0, 12],
      ]
    );
    assert.ok(SETUP_FIELDS.every(({ label, meaning }) => label.length > 0 && meaning.endsWith(".")));
  });

  it("names the six target bits that the game reads and the weapons with a start ammunition", () => {
    assert.deepEqual(TARGET_BITS.map(({ bit, name }) => [bit, name]), [
      [1, "police"],
      [2, "agents of the human player"],
      [4, "agents of other computer players"],
      [16, "civilians"],
      [32, "guards"],
      [64, "criminals"],
    ]);
    assert.deepEqual(FIRST_WEAPON_SUBTYPES, [1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);
  });
});

describe("checkSetupField", () => {
  const bytes = buildSetupLevel(SETUP);

  it("accepts each end of the range of a field", () => {
    const accepted = [
      ["players", 0], ["players", 8], ["agents", 0], ["agents", 8], ["decisionTurns", 0], ["decisionTurns", 255],
      ["bodyModifications", 0], ["bodyModifications", 3], ["timeBomb", 0], ["timeBomb", 1], ["persuadertron", 0],
      ["persuadertron", 1], ["weapon", 0], ["weapon", 1], ["weapon", 12],
    ];

    assert.deepEqual(accepted.filter(([field, value]) => checkSetupField(bytes, field, value) !== null), []);
  });

  it("refuses a value outside the range, and a value that is not a whole number", () => {
    assert.equal(checkSetupField(bytes, "players", 9), "the number of players must be a whole number from 0 to 8");
    assert.equal(checkSetupField(bytes, "players", -1), "the number of players must be a whole number from 0 to 8");
    assert.equal(checkSetupField(bytes, "agents", 9), "the number of agents of a computer player must be a whole number from 0 to 8");
    assert.equal(checkSetupField(bytes, "decisionTurns", 256), "the number of turns between decisions must be a whole number from 0 to 255");
    assert.equal(checkSetupField(bytes, "bodyModifications", 4), "the level of the body modifications must be a whole number from 0 to 3");
    assert.equal(checkSetupField(bytes, "bodyModifications", 1.5), "the level of the body modifications must be a whole number from 0 to 3");
    assert.equal(checkSetupField(bytes, "timeBomb", 2), "the time bomb byte must be 0 or 1");
    assert.equal(checkSetupField(bytes, "persuadertron", "1"), "the persuadertron byte must be 0 or 1");
  });

  it("refuses a first weapon that has no start ammunition in the game program", () => {
    assert.equal(checkSetupField(bytes, "weapon", 10), "the game program has no start ammunition for the weapon subtype 10");
    assert.equal(checkSetupField(bytes, "weapon", 13), "the game program has no start ammunition for the weapon subtype 13");
    assert.equal(checkSetupField(bytes, "weapon", 2.5), "the game program has no start ammunition for the weapon subtype 2.5");
  });

  it("refuses a target byte that changes the bits 8 and 128, which the game does not read", () => {
    assert.equal(checkSetupField(bytes, "targets", 27 | 64), null);
    assert.equal(checkSetupField(bytes, "targets", 8), null);
    assert.equal(checkSetupField(bytes, "targets", 19), "the game does not read the bits 8 and 128 of the target byte, so the editor keeps them");
    assert.equal(checkSetupField(bytes, "targets", 27 | 128), "the game does not read the bits 8 and 128 of the target byte, so the editor keeps them");
    assert.equal(checkSetupField(bytes, "targets", 256 + 8), "the target byte must be a whole number from 0 to 255");
  });

  it("refuses a field that it does not know", () => {
    assert.equal(checkSetupField(bytes, "wind", 1), "the editor cannot change this field");
  });
});

describe("setSetupField", () => {
  it("writes one byte for each field, at its offset", () => {
    const bytes = buildSetupLevel(SETUP);
    const writes = [
      ["players", 3, 114082], ["agents", 4, 114083], ["decisionTurns", 200, 114084], ["bodyModifications", 3, 114085],
      ["timeBomb", 1, 114086], ["persuadertron", 0, 114087], ["targets", 91, 114088], ["weapon", 5, 114089],
    ];

    writes.forEach(([field, value, offset]) => {
      const changed = setSetupField(bytes, field, value);

      assert.deepEqual(listChangedPositions(bytes, changed), [offset], field);
      assert.equal(changed[offset], value, field);
    });
    assert.deepEqual([...bytes.subarray(114082, 114090)], SETUP);
  });

  it("returns the bytes that came in when the value is the stored one, and restores the bytes with the old value", () => {
    const bytes = buildSetupLevel(SETUP);
    const changed = setSetupField(bytes, "agents", 2);

    assert.equal(setSetupField(bytes, "agents", 8), bytes);
    assert.deepEqual(setSetupField(changed, "agents", 8), bytes);
  });

  it("throws for a refused value", () => {
    assert.throws(() => setSetupField(buildSetupLevel(SETUP), "players", 9), /Cannot change the setup field players: the number of players/);
  });
});

describe("setSetupTargetBit", () => {
  it("sets and clears one bit and keeps the other bits, with the bits 8 and 128", () => {
    const bytes = buildSetupLevel([2, 8, 0, 0, 0, 0, 8 | 128 | 2, 0]);
    const withCivilians = setSetupTargetBit(bytes, 16, true);
    const withoutAgents = setSetupTargetBit(bytes, 2, false);

    assert.deepEqual(listChangedPositions(bytes, withCivilians), [114088]);
    assert.equal(withCivilians[114088], 8 | 128 | 2 | 16);
    assert.equal(withoutAgents[114088], 8 | 128);
    assert.deepEqual(setSetupTargetBit(withCivilians, 16, false), bytes);
    assert.equal(setSetupTargetBit(bytes, 2, true), bytes);
  });

  it("refuses a bit that the game does not read", () => {
    const bytes = buildSetupLevel(SETUP);

    assert.equal(checkSetupTargetBit(bytes, 64, true), null);
    assert.equal(checkSetupTargetBit(bytes, 8, false), "the game does not read the bit 8 of the target byte");
    assert.equal(checkSetupTargetBit(bytes, 128, true), "the game does not read the bit 128 of the target byte");
    assert.equal(checkSetupTargetBit(bytes, 3, true), "the game does not read the bit 3 of the target byte");
    assert.throws(() => setSetupTargetBit(bytes, 8, true), /Cannot change the targets: the game does not read the bit 8/);
  });
});

describe("listPlayerAgents", () => {
  it("has no computer player with 0 players or 1 player", () => {
    assert.deepEqual(listPlayerAgents(buildSetupLevel([0, 8, 0, 0, 0, 0, 0, 0], range(0, 24))), []);
    assert.deepEqual(listPlayerAgents(buildSetupLevel([1, 8, 0, 0, 0, 0, 0, 0], range(0, 24))), []);
  });

  it("gives each computer player the agents from slot 8p, as many slots as the setup says", () => {
    assert.deepEqual(listPlayerAgents(buildSetupLevel([3, 4, 0, 0, 0, 0, 0, 0], range(0, 24))), [
      { player: 1, firstSlot: 8, slots: [8, 9, 10, 11], problems: [] },
      { player: 2, firstSlot: 16, slots: [16, 17, 18, 19], problems: [] },
    ]);
  });

  it("starts at the first pedestrian of group 2 at or after slot 8p, and skips a slot of the run that is not an agent", () => {
    const bytes = buildSetupLevel([2, 4, 0, 0, 0, 0, 0, 0], [0, 10, 12, 13], [8, 9, 11]);

    assert.deepEqual(listPlayerAgents(bytes), [{ player: 1, firstSlot: 10, slots: [10, 12, 13], problems: [] }]);
  });

  it("does not count a slot that is not in use, even with the group 2", () => {
    const bytes = buildSetupLevel([2, 2, 0, 0, 0, 0, 0, 0], [9, 10]);

    bytes[32776 + 8 * 92 + 28] = 2;

    assert.deepEqual(listPlayerAgents(bytes)[0].slots, [9, 10]);
  });

  it("reports a player with no pedestrian of group 2 at or after its block", () => {
    const bytes = buildSetupLevel([3, 8, 0, 0, 0, 0, 0, 0], range(0, 16));

    assert.deepEqual(listPlayerAgents(bytes)[1], {
      player: 2,
      firstSlot: null,
      slots: [],
      problems: ["player 2 has no pedestrian of group 2 at or after slot 16: the search of the game code has no end check"],
    });
  });

  it("reports a first slot in the block of a later player, the same first slot and the shared slots", () => {
    const bytes = buildSetupLevel([3, 2, 0, 0, 0, 0, 0, 0], [0, 16, 17]);

    assert.deepEqual(listPlayerAgents(bytes), [
      {
        player: 1,
        firstSlot: 16,
        slots: [16, 17],
        problems: [
          "the first agent slot of player 1 is slot 16, which is not in its block of the slots 8 to 15",
          "player 1 and player 2 find the same first agent slot, slot 16",
        ],
      },
      { player: 2, firstSlot: 16, slots: [16, 17], problems: ["player 2 and player 1 find the same first agent slot, slot 16"] },
    ]);
  });

  it("reports the slots that two players share when their first slots are different", () => {
    const bytes = buildSetupLevel([3, 4, 0, 0, 0, 0, 0, 0], [14, 15, 16, 17, 18, 19]);
    const [first, second] = listPlayerAgents(bytes);

    assert.deepEqual(first.slots, [14, 15, 16, 17]);
    assert.deepEqual(first.problems, ["the slots 16, 17 are agents of player 1 and of player 2"]);
    assert.deepEqual(second.problems, ["the slots 16, 17 are agents of player 2 and of player 1"]);
  });

  it("finds the last slot, 255, and stops there", () => {
    const bytes = buildSetupLevel([2, 8, 0, 0, 0, 0, 0, 0], [255]);

    assert.deepEqual(listPlayerAgents(bytes)[0].slots, [255]);
  });
});

describe("checkSetupFindings", () => {
  const sound = buildSetupLevel([3, 4, 0, 0, 0, 0, 0, 0], range(0, 24));

  it("finds nothing in a level where each computer player has its agents", () => {
    assert.deepEqual(checkSetupFindings(sound, sound), []);
  });

  it("reports a computer player with no agent as an error, with the fact that the loaded file has it", () => {
    const loaded = buildSetupLevel([3, 4, 0, 0, 0, 0, 0, 0], range(0, 16));
    const edited = setSetupField(sound, "players", 4);
    const text = "player 3 has no pedestrian of group 2 at or after slot 24: the search of the game code has no end check";

    assert.deepEqual(checkSetupFindings(edited, sound), [{ category: CHECK_SETUP_NO_AGENT, severity: "error", text, ref: null }]);
    assert.deepEqual(checkSetupFindings(loaded, loaded), [
      {
        category: "setup-no-agent",
        severity: "error",
        text: "player 2 has no pedestrian of group 2 at or after slot 16: the search of the game code has no end check. The loaded file has this already.",
        ref: null,
      },
    ]);
  });

  it("reports the shared agent slots as warnings, on the first pedestrian of the player", () => {
    const bytes = buildSetupLevel([3, 2, 0, 0, 0, 0, 0, 0], [0, 16, 17]);
    const findings = checkSetupFindings(bytes, sound);

    assert.deepEqual(findings.map(({ category, severity }) => [category, severity]), [
      [CHECK_SETUP_AGENT_SLOTS, "warning"],
      ["setup-agent-slots", "warning"],
      ["setup-agent-slots", "warning"],
    ]);
    assert.equal(findings[0].text, "the first agent slot of player 1 is slot 16, which is not in its block of the slots 8 to 15");
    assert.deepEqual(findings.map(({ ref }) => ref), Array(3).fill({ kind: "pedestrian", index: 16 }));
  });

  it("reports a stored value outside the range: a warning for the loaded file, an error for a new one", () => {
    const loaded = buildSetupLevel([9, 8, 0, 4, 0, 0, 0, 10], range(0, 72));
    const edited = loaded.slice();

    edited[114083] = 9;

    assert.deepEqual(checkSetupFindings(edited, loaded).filter(({ category }) => category === CHECK_SETUP_RANGE), [
      { category: "setup-range", severity: "warning", text: "the number of players must be a whole number from 0 to 8, and the setup has 9. The loaded file has this already.", ref: null },
      { category: "setup-range", severity: "error", text: "the number of agents of a computer player must be a whole number from 0 to 8, and the setup has 9", ref: null },
      { category: "setup-range", severity: "warning", text: "the level of the body modifications must be a whole number from 0 to 3, and the setup has 4. The loaded file has this already.", ref: null },
      { category: "setup-range", severity: "warning", text: "the game program has no start ammunition for the weapon subtype 10. The loaded file has this already.", ref: null },
    ]);
  });
});
