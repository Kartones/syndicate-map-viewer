import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { describeOrdersOverlay, describeOrdersPanel } from "./orders-panel.js";
import { buildEmptyLevel, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import { taskAt, writeTask, writeTaskList } from "../../test-support/tasks.js";

const PED_8_LINK = 32776 + 8 * 92 - 32774;
const NO_CONTEXT = { selection: null };

/*
  Record 0: attack player 0. Player 2: list 3 -> 5 -> 6 (walk, wait 50, kill pedestrian 8). Each player: list 9
  (walk, then walk).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 10, 20, [pedestrianAt(8), vehicleAt(3)], [1, 2]);
  bytes[114082] = 3;
  writeTask(bytes, 0, { kind: 3 });
  writeTaskList(bytes, [3, 5, 6], 2, [{ kind: 1, second: 3, a: 71 * 256 + 60, b: 40 * 256 + 52, c: 256 }, { kind: 7, a: 50 }, { kind: 8, a: PED_8_LINK }]);
  writeTaskList(bytes, [9, 10], 255, [{ kind: 1, second: 3, a: 300, b: 400, c: 128 }, { kind: 1, second: 3, a: 600, b: 700, c: 128 }]);

  return bytes;
};

const idsOf = (controls) => controls.map(({ id }) => id);

describe("describeOrdersPanel", () => {
  const panel = describeOrdersPanel(buildLevel(), NO_CONTEXT);

  it("has a section for the default order, one for each list and one for a new list", () => {
    assert.deepEqual(panel.sections.map(({ title }) => title), [
      "Default order (record 0)",
      "Player 2, list at record 3",
      "Each computer player (255), list at record 9",
      "New list",
    ]);
    assert.deepEqual(panel.notes, ["Free records: 122 of 127."]);
    assert.deepEqual(panel.warnings, []);
  });

  it("is plain data", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel);
  });

  it("gives each order of a list as a numbered line in plain words, with its record", () => {
    assert.deepEqual(panel.sections[1].items.map(({ text }) => text), [
      "1. walk to tile 71, 40, level 2 (record 3)",
      "2. wait 50 decisions or until the squad is near (record 5)",
      "3. kill pedestrian 8 (record 6)",
    ]);
    assert.equal(panel.sections[0].items[0].text, "attack the agents of player 0 (the human player)");
  });

  it("gives the target of a line: the position of a walk order, the entity of a kill order, and none for a wait", () => {
    const [walk, wait, kill] = panel.sections[1].items;

    assert.deepEqual(walk.target, { position: { tileI: 71 * 256 + 60, tileJ: 40 * 256 + 52, tileK: 256 } });
    assert.equal(wait.target, null);
    assert.deepEqual(kill.target, { ref: { kind: "pedestrian", index: 8 } });
  });

  it("gives each order the field of its number and the buttons Up, Down and Remove", () => {
    const [walk, wait, kill] = panel.sections[1].items;

    assert.deepEqual(idsOf(walk.controls), ["order-3-tile", "order-3-up", "order-3-down", "order-3-remove"]);
    assert.deepEqual(idsOf(wait.controls), ["order-5-value", "order-5-up", "order-5-down", "order-5-remove"]);
    assert.deepEqual(idsOf(kill.controls), ["order-6-target", "order-6-up", "order-6-down", "order-6-remove"]);
  });

  it("describes the number field of a wait with its range and its edit", () => {
    const [field] = panel.sections[1].items[1].controls;

    assert.deepEqual(field, {
      id: "order-5-value",
      kind: "number",
      label: "Decisions",
      hint: "Set the number of decisions that the agents wait. From the game code, the wait also ends when the squad is near. This change is unverified in the game.",
      reason: null,
      value: 50,
      min: 1,
      max: 32767,
      options: [],
      edit: { type: "order-value", index: 5 },
      valueName: "value",
      picks: false,
    });
  });

  it("describes the place of a walk order as a text of column, row and level", () => {
    const [field] = panel.sections[1].items[0].controls;

    assert.equal(field.kind, "text");
    assert.equal(field.value, "71, 40, 2");
    assert.deepEqual(field.edit, { type: "order-tile", index: 3 });
    assert.equal(field.valueName, "text");
  });

  it("disables Up for the first order and Down for the last one, with the reason in the hint", () => {
    const [walk, , kill] = panel.sections[1].items;
    const find = (item, id) => item.controls.find((control) => control.id === id);

    assert.equal(find(walk, "order-3-up").reason, "it is the first order of its list");
    assert.equal(find(walk, "order-3-up").hint, "Up is not possible: it is the first order of its list.");
    assert.equal(find(walk, "order-3-down").reason, null);
    assert.deepEqual(find(walk, "order-3-down").edit, { type: "order-move", index: 3, direction: 1 });
    assert.deepEqual(find(kill, "order-6-up").edit, { type: "order-move", index: 6, direction: -1 });
    assert.equal(find(kill, "order-6-down").reason, "it is the last order of its list");
    assert.deepEqual(find(kill, "order-6-remove").edit, { type: "order-remove", index: 6 });
  });

  it("enables Set to selected only for a selected entity of the kind of the order", () => {
    const targetOf = (selection) => describeOrdersPanel(buildLevel(), { selection }).sections[1].items[2].controls[0];

    assert.equal(targetOf(null).reason, "select an entity with the Entities tool first");
    assert.equal(targetOf({ kind: "vehicle", index: 3 }).reason, "the target of this order must be a pedestrian");
    assert.equal(targetOf({ kind: "pedestrian", index: 8 }).reason, "it is the target already");
    assert.equal(targetOf({ kind: "pedestrian", index: 8 }).hint, "Set to selected is not possible: it is the target already.");
    assert.deepEqual(targetOf(null).edit, { type: "order-entity", index: 6 });
  });

  it("gives each list a player field, a menu of the orders of the game code and a Delete button", () => {
    const [player, add, remove] = panel.sections[1].controls;

    assert.deepEqual([player.id, add.id, remove.id], ["order-list-3-player", "order-list-3-add", "order-list-3-delete"]);
    assert.deepEqual([player.value, player.min, player.max, player.valueName], [2, 1, 255, "player"]);
    assert.deepEqual(player.edit, { type: "order-list-player", first: 3 });
    assert.equal(add.kind, "select");
    assert.equal(add.value, "");
    assert.deepEqual(add.options.map(({ value }) => value), [
      "", "walk", "enter-vehicle", "leave-vehicle", "adrenaline", "time-bomb", "attack", "objectives", "group-mode", "self-destruct", "wait", "kill", "persuade", "destroy", "stop",
    ]);
    assert.deepEqual(add.options[0], { value: "", text: "Add an order..." });
    assert.deepEqual(add.options[10], { value: "wait", text: "wait" });
    assert.deepEqual(add.edit, { type: "order-add", first: 3 });
    assert.equal(add.valueName, "id");
    assert.deepEqual(remove.edit, { type: "order-list-delete", first: 3 });
  });

  it("gives the default order its number field and a menu that replaces it, and no button that moves or removes it", () => {
    const [item] = panel.sections[0].items;

    assert.deepEqual(idsOf(item.controls), ["order-0-value", "order-0-kind"]);
    assert.deepEqual(item.controls[1].edit, { type: "order-kind", index: 0 });
    assert.equal(item.controls[1].options[0].text, "Change to...");
    assert.deepEqual(panel.sections[0].notes, ["From the game code, an agent that finds no list runs this order."]);
  });

  it("creates a list from a menu, and gives the reason when no record is free", () => {
    const [create] = panel.sections[3].controls;

    assert.equal(create.id, "order-new-list");
    assert.deepEqual(create.edit, { type: "order-list-create" });
    assert.equal(create.reason, null);

    const full = buildLevel();

    for (let index = 1; index < 128; index += 1) {
      full[taskAt(index) + 5] = 1;
    }

    const [refused] = describeOrdersPanel(full, NO_CONTEXT).sections.at(-1).controls;

    assert.equal(refused.reason, "no free task record: 127 of 127 in use");
    assert.equal(refused.hint, "Create a list is not possible: no free task record: 127 of 127 in use.");
  });

  it("shows the warnings of an order on its line", () => {
    const bytes = buildLevel();
    writeTask(bytes, 5, { next: 6, prev: 3, player: 2, kind: 2 });

    const [, bomb] = describeOrdersPanel(bytes, NO_CONTEXT).sections[1].items;

    assert.deepEqual(bomb.warnings, ["No computer agent gets a time bomb: the setup byte at offset 114086 is 0."]);
  });

  it("says when the level has no list", () => {
    const bytes = buildEmptyLevel();
    writeTask(bytes, 0, { kind: 3 });

    const empty = describeOrdersPanel(bytes, NO_CONTEXT);

    assert.deepEqual(empty.notes, ["Free records: 127 of 127.", "This level has no list. Each computer agent runs the default order."]);
    assert.equal(empty.sections.length, 2);
  });

  it("gives no edit control to the orders of a list with broken links, and disables the controls of the list", () => {
    const bytes = buildLevel();
    writeUint16(bytes, taskAt(6), 40);

    const section = describeOrdersPanel(bytes, NO_CONTEXT).sections[1];

    assert.deepEqual(section.warnings, ["The links of this list break the rules, so the editor does not change it."]);
    assert.deepEqual(section.items.map(({ controls }) => controls.length), [0, 0, 0]);
    assert.deepEqual(section.controls.map(({ reason }) => reason), Array(3).fill("the list of this record has broken links"));
  });
});

describe("describeOrdersOverlay", () => {
  const overlay = describeOrdersOverlay(buildLevel());
  const GREEN = [0.35, 1, 0.45];

  it("has a green marker for each walk order, which a drag moves", () => {
    assert.deepEqual(overlay.markers, [
      { position: { tileI: 71 * 256 + 60, tileJ: 40 * 256 + 52, tileK: 256 }, color: GREEN, isOnTop: false, edit: { type: "order-position", index: 3 } },
      { position: { tileI: 300, tileJ: 400, tileK: 128 }, color: GREEN, isOnTop: false, edit: { type: "order-position", index: 9 } },
      { position: { tileI: 600, tileJ: 700, tileK: 128 }, color: GREEN, isOnTop: false, edit: { type: "order-position", index: 10 } },
    ]);
    assert.deepEqual(overlay.rings, []);
  });

  it("joins the walk orders of one list with a line, and not those of two lists", () => {
    assert.deepEqual(overlay.lines, [
      { from: { tileI: 300, tileJ: 400, tileK: 128 }, to: { tileI: 600, tileJ: 700, tileK: 128 }, color: GREEN, isOnTop: false },
    ]);
  });

  it("shows a walk order of record 0, and no order of a free record", () => {
    const bytes = buildEmptyLevel();
    writeTask(bytes, 0, { kind: 1, second: 3, a: 1000, b: 2000, c: 128 });
    writeTask(bytes, 4, { player: 0, kind: 1, second: 3, a: 5, b: 6, c: 0 });

    assert.deepEqual(describeOrdersOverlay(bytes).markers.map(({ edit }) => edit), [{ type: "order-position", index: 0 }]);
  });

  it("gives no drag to the marker of a list with broken links", () => {
    const bytes = buildLevel();
    writeUint16(bytes, taskAt(10), 40);

    assert.deepEqual(describeOrdersOverlay(bytes).markers.map(({ edit }) => edit?.index ?? null), [3, null, null]);
  });
});
