import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { listChangedPositions, pedestrianAt, writeUint16 } from "../../test-support/game-level.js";
import { buildSetupLevel, range } from "../../test-support/game-setup.js";
import { DIFFICULTY_EDITS } from "./difficulty-edits.js";
import { PLAYER_COLORS, describeDifficultyOverlay, describeDifficultyPanel, listAgentMarks } from "./difficulty-panel.js";

const CONTEXT = { selection: null, map: null, animation: null, tileTypes: null };
const SETUP = [3, 4, 1, 2, 1, 0, 27, 5];

const buildLevel = () => buildSetupLevel(SETUP, range(0, 24));
const describe_ = (level) => describeDifficultyPanel(level, { ...CONTEXT, loaded: level });
const findControl = (panel, id) =>
  panel.sections.flatMap((section) => [...section.controls, ...section.items.flatMap((item) => item.controls)]).find((control) => control.id === id);

describe("describeDifficultyPanel", () => {
  const panel = describe_(buildLevel());

  it("has three sections: the setup, the targets and the agents of the computer players", () => {
    assert.deepEqual(panel.sections.map(({ title }) => title), ["Setup", "Targets", "Agents of the computer players"]);
    assert.deepEqual(panel.notes, ["The setup of the computer players, at offset 114082 of the level file. The use of each byte comes from the game code."]);
    assert.deepEqual(panel.warnings, []);
  });

  it("shows each field with its value, its meaning and a control that sends its edit", () => {
    const [setup] = panel.sections;

    assert.deepEqual(setup.items.map(({ text }) => text), [
      "Players: 3",
      "Agents of a computer player: 4",
      "Turns between decisions: 1 (each turn)",
      "Body modifications: 2",
      "Time bomb: yes",
      "Persuadertron: no",
      "First weapon: 5 (uzi)",
    ]);
    assert.deepEqual(setup.items[0].notes, ["Player 0 is the human player. The players 1 and up are computer players."]);
    assert.deepEqual(findControl(panel, "difficulty-players"), {
      id: "difficulty-players",
      kind: "number",
      label: "Players",
      hint: "Set the number of players, from 0 to 8. Player 0 is the human player. From the game code, each computer player p needs a pedestrian of group 2 at or after slot 8p. This change is unverified in the game.",
      reason: null,
      value: 3,
      min: 0,
      max: 8,
      options: null,
      edit: { type: "setup-field", field: "players" },
      valueName: "value",
      picks: false,
    });
    assert.deepEqual(
      ["agents", "decisionTurns", "bodyModifications"].map((field) => [findControl(panel, `difficulty-${field}`).value, findControl(panel, `difficulty-${field}`).max]),
      [[4, 8], [1, 255], [2, 3]]
    );
  });

  it("shows each turn for 0 and 1 turns between decisions, and the number above", () => {
    const texts = [0, 1, 2].map((turns) => describe_(buildSetupLevel([2, 8, turns, 0, 0, 0, 0, 0], range(0, 16))).sections[0].items[2].text);

    assert.deepEqual(texts, ["Turns between decisions: 0 (each turn)", "Turns between decisions: 1 (each turn)", "Turns between decisions: 2"]);
  });

  it("has a checkbox for each of the two gifts", () => {
    const bomb = findControl(panel, "difficulty-timeBomb");

    assert.deepEqual([bomb.kind, bomb.value, bomb.label, bomb.edit, bomb.valueName], ["checkbox", true, "Each computer agent gets a time bomb", { type: "setup-field", field: "timeBomb" }, "value"]);
    assert.equal(findControl(panel, "difficulty-persuadertron").value, false);
  });

  it("offers 0 and the weapons with a start ammunition as the first weapon", () => {
    const weapon = findControl(panel, "difficulty-weapon");

    assert.deepEqual([weapon.kind, weapon.value], ["select", 5]);
    assert.deepEqual(weapon.options.map(({ value }) => value), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);
    assert.equal(weapon.options[0].text, "0: the best weapon the player has researched");
    assert.equal(weapon.options[5].text, "5: uzi, 49 shots at the start");
    assert.equal(describe_(buildSetupLevel([1, 0, 0, 0, 0, 0, 0, 0])).sections[0].items[6].text, "First weapon: 0 (the best weapon the player has researched)");
  });

  it("keeps a stored first weapon that has no start ammunition in the list, and warns", () => {
    const strange = describe_(buildSetupLevel([1, 0, 0, 0, 0, 0, 0, 10]));

    assert.deepEqual(findControl(strange, "difficulty-weapon").options.at(-1), { value: 10, text: "10: scanner, no start ammunition in the game program" });
    assert.deepEqual(strange.warnings, ["The game program has no start ammunition for the weapon subtype 10. The loaded file has this already."]);
  });

  it("has a checkbox for each target bit that the game reads, and a note about a stored bit that it does not read", () => {
    const [, targets] = panel.sections;

    assert.deepEqual(targets.controls.map(({ id, label, value }) => [id, label, value]), [
      ["difficulty-target-1", "Police", true],
      ["difficulty-target-2", "Agents of the human player", true],
      ["difficulty-target-4", "Agents of other computer players", false],
      ["difficulty-target-16", "Civilians", true],
      ["difficulty-target-32", "Guards", false],
      ["difficulty-target-64", "Criminals", false],
    ]);
    assert.deepEqual(targets.controls[3].edit, { type: "setup-target-bit", bit: 16 });
    assert.equal(targets.controls[3].valueName, "value");
    assert.deepEqual(targets.notes, [
      "The kinds of pedestrians that the computer agents shoot at, from the game code. Byte value: 27.",
      "The byte also holds the bit 8, which the game does not read. The editor keeps it.",
    ]);
    assert.equal(describe_(buildSetupLevel([1, 0, 0, 0, 0, 0, 3, 0])).sections[1].notes.length, 1);
  });

  it("lists the pedestrians that become the agents of each computer player, with the colour of its rings", () => {
    const [, , agents] = panel.sections;

    assert.deepEqual(agents.items.map(({ text, target, warnings }) => [text, target, warnings]), [
      ["Player 1 (green): pedestrians 8 to 11", { ref: { kind: "pedestrian", index: 8 } }, []],
      ["Player 2 (violet): pedestrians 16 to 19", { ref: { kind: "pedestrian", index: 16 } }, []],
    ]);
    assert.match(agents.notes[0], /^From the game code, the agents of player p start at the first pedestrian of group 2 at or after slot 8p\./);
  });

  it("lists single slots, slots with a hole and a player with no agent, with the warnings of the rule", () => {
    const level = buildSetupLevel([4, 3, 0, 0, 0, 0, 0, 0], [0, 8, 10, 16], [9]);
    const items = describe_(level).sections[2].items;

    assert.deepEqual(items.map(({ text }) => text), ["Player 1 (green): pedestrians 8, 10", "Player 2 (violet): pedestrian 16", "Player 3 (pink): no agent"]);
    assert.equal(items[2].target, null);
    assert.deepEqual(items[2].warnings, ["Player 3 has no pedestrian of group 2 at or after slot 24: the search of the game code has no end check."]);
  });

  it("says when the level has no computer player or gives no agent", () => {
    assert.deepEqual(describe_(buildSetupLevel([1, 8, 0, 0, 0, 0, 0, 0], range(0, 8))).sections[2].items, []);
    assert.equal(describe_(buildSetupLevel([1, 8, 0, 0, 0, 0, 0, 0], range(0, 8))).sections[2].notes.at(-1), "This level has no computer player.");
    assert.equal(describe_(buildSetupLevel([2, 0, 0, 0, 0, 0, 0, 0], range(0, 16))).sections[2].items[0].text, "Player 1 (green): no agent, the setup gives 0 agents");
  });

  it("is plain data", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel);
  });
});

describe("the marks of the computer agents", () => {
  const level = buildLevel();

  writeUint16(level, pedestrianAt(8) + 4, 1000);
  writeUint16(level, pedestrianAt(8) + 6, 2000);
  writeUint16(level, pedestrianAt(8) + 8, 256);

  it("lists each agent one time, with its player, the colour of the player and its position", () => {
    const marks = listAgentMarks(level);

    assert.equal(marks.length, 8);
    assert.deepEqual(marks[0], { ref: { kind: "pedestrian", index: 8 }, player: 1, color: [0.4, 1, 0.4], position: { tileI: 1000, tileJ: 2000, tileK: 256 } });
    assert.deepEqual(marks.map(({ player }) => player), [1, 1, 1, 1, 2, 2, 2, 2]);
    assert.deepEqual(marks[4].color, PLAYER_COLORS[2].color);
  });

  it("gives a slot that two players take to the first of them", () => {
    const shared = buildSetupLevel([3, 2, 0, 0, 0, 0, 0, 0], [0, 16, 17]);

    assert.deepEqual(listAgentMarks(shared).map(({ ref, player }) => [ref.index, player]), [[16, 1], [17, 1]]);
  });

  it("draws a ring on each agent, and no line and no marker", () => {
    const overlay = describeDifficultyOverlay(level, CONTEXT);

    assert.deepEqual(overlay.lines, []);
    assert.deepEqual(overlay.markers, []);
    assert.equal(overlay.rings.length, 8);
    assert.deepEqual(overlay.rings[0], { position: { tileI: 1000, tileJ: 2000, tileK: 256 }, color: [0.4, 1, 0.4] });
  });

  it("has a colour for each of the 7 computer players, and none is a colour of the scripts or the objectives", () => {
    const taken = [[1, 0.9, 0.2], [0.3, 0.85, 1], [1, 0.55, 0.1], [1, 0.2, 0.2]].map(String);
    const colors = [1, 2, 3, 4, 5, 6, 7].map((player) => String(PLAYER_COLORS[player].color));

    assert.equal(new Set(colors).size, 7);
    assert.deepEqual(colors.filter((color) => taken.includes(color)), []);
  });
});

describe("DIFFICULTY_EDITS", () => {
  const level = buildLevel();
  const plan = (type, args) => DIFFICULTY_EDITS[type].plan(level, args, CONTEXT);

  it("writes the byte of a field, from a number, a text of a selector or a checkbox", () => {
    assert.deepEqual(listChangedPositions(level, plan("setup-field", { field: "agents", value: 8 }).level), [114083]);
    assert.equal(plan("setup-field", { field: "weapon", value: "9" }).level[114089], 9);
    assert.equal(plan("setup-field", { field: "persuadertron", value: true }).level[114087], 1);
    assert.equal(plan("setup-field", { field: "timeBomb", value: false }).level[114086], 0);
    assert.equal(plan("setup-field", { field: "agents", value: 8 }).reason, null);
  });

  it("refuses a value outside the range and keeps the level", () => {
    const refused = plan("setup-field", { field: "bodyModifications", value: 4 });

    assert.equal(refused.reason, "the level of the body modifications must be a whole number from 0 to 3");
    assert.equal(refused.level, level);
    assert.equal(plan("setup-field", { field: "players", value: "" }).reason, "the number of players must be a whole number from 0 to 8");
    assert.equal(DIFFICULTY_EDITS["setup-field"].verb, "change the setup");
  });

  it("returns the level that came in when the value is the stored one", () => {
    assert.equal(plan("setup-field", { field: "players", value: 3 }).level, level);
  });

  it("sets and clears a target bit, and refuses a bit that the game does not read", () => {
    assert.equal(plan("setup-target-bit", { bit: 4, value: true }).level[114088], 31);
    assert.equal(plan("setup-target-bit", { bit: 1, value: false }).level[114088], 26);
    assert.equal(plan("setup-target-bit", { bit: 8, value: false }).reason, "the game does not read the bit 8 of the target byte");
    assert.equal(DIFFICULTY_EDITS["setup-target-bit"].verb, "change the targets");
  });
});
