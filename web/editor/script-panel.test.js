import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, linkTo, pedestrianAt, placeList, vehicleAt, writeScriptStep, writeUint16 } from "../../test-support/game-level.js";
import { giveScript, placeStandingPedestrian } from "../../test-support/scripts.js";
import { SCRIPT_EDITS } from "./script-edits.js";
import { describeScriptOverlay, describeScriptPanel, listScriptMarkerEdits } from "./script-panel.js";

const PED = { kind: "pedestrian", index: 20 };
const OTHER = { kind: "pedestrian", index: 21 };

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeStandingPedestrian(bytes, 20, 30, 40);
  placeStandingPedestrian(bytes, 21, 31, 40);
  placeList(bytes, 32, 40, [vehicleAt(3)], [2]);
  giveScript(
    bytes,
    20,
    [
      { index: 5, type: 1, x: 60, z: 80, level: 2 },
      { index: 9, type: 5, link: 100 },
      { index: 6, type: 2, link: linkTo(vehicleAt(3)) },
      { index: 7, type: 8, x: 10, z: 21, level: 3 },
      { index: 8, type: 11 },
    ],
    9
  );

  return bytes;
};

const describe20 = (level = buildLevel()) => describeScriptPanel(level, { selection: PED });

const controlIds = (controls) => controls.map(({ id }) => id);

describe("describeScriptPanel", () => {
  it("has no panel without a selected pedestrian", () => {
    assert.equal(describeScriptPanel(buildLevel(), { selection: null }), null);
    assert.equal(describeScriptPanel(buildLevel(), { selection: { kind: "vehicle", index: 3 } }), null);
    assert.equal(describeScriptPanel(buildLevel(), { selection: { kind: "pedestrian", index: 22 } }), null);
  });

  it("shows the start, the current step, the first point, the place of the pedestrian and the free entries", () => {
    const panel = describe20();

    assert.deepEqual(panel.notes, [
      "Start: entry 5. Current: entry 9.",
      "The script repeats from its first step.",
      "First point: tile 30, 40, level 2.",
      "Pedestrian: tile 30, 40, level 1.",
      "Free script entries: 2042 of 2047.",
    ]);
    assert.deepEqual(panel.warnings, []);
    assert.equal(panel.sections.length, 1);
  });

  it("lists the steps with their texts, marks the current step and a step that ends the mission", () => {
    const [{ items }] = describe20().sections;

    assert.deepEqual(items.map(({ text }) => text), [
      "1. entry 5: type 1, walk to a point, x 60, z 80, level 2",
      "2. entry 9: type 5, wait for 100 game turns",
      "3. entry 6: type 2, go to vehicle 3 and use it",
      "4. entry 7: type 8, wait until an agent is in the zone of 5 x 7 tiles from this point, x 10, z 21, level 3",
      "5. entry 8: type 11, the mission succeeds at once",
    ]);
    assert.deepEqual(items.map(({ mark }) => mark), [null, "current", null, null, "danger"]);
    assert.deepEqual(items.map(({ notes }) => notes), [[], ["This is the current step."], [], [], []]);
    assert.deepEqual(items.map(({ warnings }) => warnings), [[], [], [], [], ["This step ends the mission at once."]]);
  });

  it("gives each step a target to show: its position or the entity of its link", () => {
    const [{ items }] = describe20().sections;

    assert.deepEqual(items.map(({ target }) => target), [
      { position: { tileI: 60 * 128 + 64, tileJ: 80 * 128 + 64, tileK: 256 } },
      null,
      { ref: { kind: "vehicle", index: 3 } },
      { position: { tileI: 10 * 128 + 64, tileJ: 21 * 128 + 64, tileK: 384 } },
      null,
    ]);
  });

  it("gives each step the controls of its type", () => {
    const [{ items }] = describe20().sections;

    assert.deepEqual(controlIds(items[0].controls), ["script-step-5-type", "script-step-5-place", "script-step-5-up", "script-step-5-down", "script-step-5-remove", "script-step-5-add"]);
    assert.deepEqual(controlIds(items[1].controls), ["script-step-9-type", "script-step-9-count", "script-step-9-up", "script-step-9-down", "script-step-9-remove", "script-step-9-add"]);
    assert.deepEqual(controlIds(items[2].controls), ["script-step-6-type", "script-step-6-target", "script-step-6-up", "script-step-6-down", "script-step-6-remove", "script-step-6-add"]);
    assert.deepEqual(controlIds(items[4].controls), ["script-step-8-type", "script-step-8-up", "script-step-8-down", "script-step-8-remove", "script-step-8-add"]);
  });

  it("describes the type selector with the 11 types of the game code", () => {
    const [type] = describe20().sections[0].items[1].controls;

    assert.deepEqual(type, {
      id: "script-step-9-type",
      kind: "select",
      label: "Type",
      hint: "Change the type of this step. From the game code, the game handles the types 1 to 11. The step keeps a position or a link that fits the new type. This change is unverified in the game.",
      reason: null,
      value: 5,
      min: null,
      max: null,
      options: [
        { value: 1, text: "1 walk to a point" },
        { value: 2, text: "2 go to a vehicle and use it" },
        { value: 3, text: "3 leave the vehicle" },
        { value: 4, text: "4 wait until on the tile of an entity" },
        { value: 5, text: "5 wait for a count" },
        { value: 6, text: "6 go to a pedestrian" },
        { value: 7, text: "7 the mission fails" },
        { value: 8, text: "8 wait until an agent is in the zone" },
        { value: 9, text: "9 walk around with no target" },
        { value: 10, text: "10 the train stops and waits" },
        { value: 11, text: "11 the mission succeeds at once" },
      ],
      edit: { type: "script-step-type", index: 9 },
      valueName: "stepType",
      picks: false,
    });
  });

  it("describes the fields: a position text, a count from 1 to 500 and a list of the vehicles", () => {
    const [{ items }] = describe20().sections;
    const [, place] = items[0].controls;
    const [, count] = items[1].controls;
    const [, target] = items[2].controls;
    const [, zone] = items[3].controls;

    assert.deepEqual([place.kind, place.label, place.value, place.valueName, place.edit], ["text", "x, z, level", "60, 80, 2", "text", { type: "script-step-place", index: 5 }]);
    assert.match(place.hint, /^Type the position of this step/);
    assert.match(zone.hint, /^Type the corner of the zone/);
    assert.deepEqual([count.kind, count.value, count.min, count.max, count.valueName, count.edit], ["number", 100, 1, 500, "count", { type: "script-step-count", index: 9 }]);
    assert.deepEqual([target.kind, target.label, target.value, target.valueName], ["select", "Vehicle", 3, "target"]);
    assert.deepEqual(target.options, [{ value: "", text: "Select a vehicle..." }, { value: 3, text: "vehicle 3" }]);
  });

  it("lists the other pedestrians for a step that names a pedestrian, and shows no value for a step with no link", () => {
    const level = buildLevel();

    writeScriptStep(level, 6, { type: 6, next: 56 });

    const [, target] = describe20(level).sections[0].items[2].controls;

    assert.deepEqual([target.label, target.value], ["Pedestrian", ""]);
    assert.deepEqual(target.options, [{ value: "", text: "Select a pedestrian..." }, { value: 21, text: "pedestrian 21" }]);
    assert.match(target.hint, /^Select the pedestrian that this step names/);
  });

  it("shows no value for a step of type 2 whose link names a pedestrian, and a click still shows that pedestrian", () => {
    const level = buildLevel();

    writeScriptStep(level, 6, { type: 2, next: 56, link: linkTo(pedestrianAt(21)) });

    const [, target] = describe20(level).sections[0].items[2].controls;

    assert.equal(target.value, "");
    assert.deepEqual(describe20(level).sections[0].items[2].target, { ref: { kind: "pedestrian", index: 21 } });
  });

  it("disables Up on the first step and Down on the last step, with the reason in the hint", () => {
    const [{ items }] = describe20().sections;
    const up = items[0].controls.find(({ id }) => id === "script-step-5-up");
    const down = items[4].controls.find(({ id }) => id === "script-step-8-down");
    const middle = items[1].controls.find(({ id }) => id === "script-step-9-up");

    assert.deepEqual([up.reason, up.hint], ["it is the first step", "Up is not possible: it is the first step."]);
    assert.deepEqual([down.reason, down.hint], ["it is the last step", "Down is not possible: it is the last step."]);
    assert.deepEqual([up.edit, down.edit], [{ type: "script-step-move", index: 5, direction: -1 }, { type: "script-step-move", index: 8, direction: 1 }]);
    assert.deepEqual([middle.reason, middle.kind, middle.label], [null, "button", "Up"]);
  });

  it("has a menu to add a step after each step and at the end, and a menu to delete the script", () => {
    const [{ items, controls }] = describe20().sections;
    const addAfter = items[0].controls.at(-1);
    const [add, remove] = controls;

    assert.deepEqual([addAfter.value, addAfter.options[0], addAfter.options.length, addAfter.edit, addAfter.valueName], ["", { value: "", text: "Add after..." }, 12, { type: "script-step-add", after: 5 }, "stepType"]);
    assert.deepEqual([add.id, add.options[0], add.edit], ["script-add", { value: "", text: "Add a step..." }, { type: "script-step-add", after: 8 }]);
    assert.deepEqual([remove.id, remove.value, remove.valueName, remove.edit], ["script-delete", "", "endState", { type: "script-delete" }]);
    assert.deepEqual(remove.options, [
      { value: "", text: "Delete script..." },
      { value: "standing", text: "and stand (status 0)" },
      { value: "wander", text: "and walk around (status 29)" },
    ]);
  });

  it("disables Remove for the only step of a script", () => {
    const level = buildEmptyLevel();

    placeStandingPedestrian(level, 20, 30, 40);
    giveScript(level, 20, [{ index: 5, type: 9 }]);

    const remove = describe20(level).sections[0].items[0].controls.find(({ id }) => id === "script-step-5-remove");

    assert.equal(remove.hint, "Remove is not possible: it is the only step: delete the script.");
  });

  it("warns about a broken chain, a current step outside the chain, the status 0 and the problems of a step", () => {
    const level = buildLevel();

    writeUint16(level, 97128 + 8 * 8, 5 * 8);
    writeUint16(level, pedestrianAt(20) + 38, 100 * 8);
    writeUint16(level, 97128 + 6 * 8 + 2, 0);
    level[pedestrianAt(20) + 25] = 0;

    const panel = describe20(level);

    assert.deepEqual(panel.warnings, [
      "The chain of steps does not end correctly.",
      "The current step is not in this chain.",
      "This pedestrian has the status 0. From the game code, it never starts its script.",
    ]);
    assert.deepEqual(panel.sections[0].items[2].warnings, ["It names no vehicle."]);
    assert.equal(panel.sections[0].items[0].controls[0].reason, "the chain of the script does not end correctly");
    assert.equal(panel.sections[0].controls[1].hint, "Delete script is not possible: the chain of the script does not end correctly.");
    assert.equal(panel.sections[0].controls[0].hint, "Add is not possible: the chain of the script does not end correctly.");
  });

  it("warns that the game does not run the script of a pedestrian of the block of the human player", () => {
    const level = buildEmptyLevel();

    placeStandingPedestrian(level, 2, 30, 40);
    giveScript(level, 2, [{ index: 5, type: 9 }]);

    const panel = describeScriptPanel(level, { selection: { kind: "pedestrian", index: 2 } });

    assert.deepEqual(panel.warnings, ["The game does not run this script: the slots 0 to 7 are the block of the human player."]);
  });

  it("keeps a type with no handler in the type selector", () => {
    const level = buildLevel();

    level[97128 + 9 * 8 + 7] = 16;

    const [type] = describe20(level).sections[0].items[1].controls;

    assert.deepEqual([type.value, type.options.at(-1)], [16, { value: 16, text: "16 no handler" }]);
    assert.deepEqual(describe20(level).sections[0].items[1].warnings, ["The game code has no handler for the type 16."]);
  });

  it("has the menu that creates a script for a pedestrian with no script", () => {
    const panel = describeScriptPanel(buildLevel(), { selection: OTHER });
    const [create] = panel.sections[0].controls;

    assert.deepEqual(panel.notes, ["This pedestrian has no script.", "Free script entries: 2042 of 2047."]);
    assert.deepEqual(panel.sections[0].items, []);
    assert.deepEqual([create.id, create.kind, create.reason, create.value, create.options[0], create.options.length, create.edit, create.valueName], [
      "script-create", "select", null, "", { value: "", text: "Create a script..." }, 12, { type: "script-create" }, "stepType",
    ]);
  });

  it("gives the reason when the pedestrian cannot get a script", () => {
    const level = buildLevel();

    level[pedestrianAt(21) + 10] = 5;

    const [create] = describeScriptPanel(level, { selection: OTHER }).sections[0].controls;

    assert.equal(create.hint, "Create script is not possible: it is inside a vehicle: take it out first.");
  });

  it("is plain data, and each edit of a control is an edit of the table", () => {
    const panel = describe20();
    const controls = [...panel.sections[0].controls, ...panel.sections[0].items.flatMap((item) => item.controls)];

    assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel);
    assert.deepEqual(controls.filter(({ edit }) => !(edit.type in SCRIPT_EDITS)), []);
    assert.equal(new Set(controls.map(({ id }) => id)).size, controls.length);
  });
});

describe("the overlay and the markers of the selected script", () => {
  it("draws the zone of a step of type 8: 5 tiles along x and 7 along z from the tile of the step, at its level", () => {
    const { lines, markers, rings } = describeScriptOverlay(buildLevel(), { selection: PED });
    const corner = (column, row) => ({ tileI: column * 256, tileJ: row * 256, tileK: 384 });

    assert.deepEqual(lines.map(({ from, to }) => [from, to]), [
      [corner(5, 10), corner(10, 10)],
      [corner(10, 10), corner(10, 17)],
      [corner(10, 17), corner(5, 17)],
      [corner(5, 17), corner(5, 10)],
    ]);
    assert.deepEqual(lines.map(({ color, isOnTop }) => [color, isOnTop]), Array.from({ length: 4 }, () => [[0.8, 0.45, 1], true]));
    assert.deepEqual([markers, rings], [[], []]);
  });

  it("draws nothing for a script with no step of type 8 and with no selected pedestrian", () => {
    const empty = { lines: [], markers: [], rings: [] };

    assert.deepEqual(describeScriptOverlay(buildLevel(), { selection: OTHER }), empty);
    assert.deepEqual(describeScriptOverlay(buildLevel(), { selection: null }), empty);
  });

  it("gives the drag edit of each step with a position", () => {
    assert.deepEqual(listScriptMarkerEdits(buildLevel(), PED), [
      { stepIndex: 5, edit: { type: "script-step-position", index: 5 } },
      { stepIndex: 7, edit: { type: "script-step-position", index: 7 } },
    ]);
    assert.deepEqual(listScriptMarkerEdits(buildLevel(), null), []);
  });
});
