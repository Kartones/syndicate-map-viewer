import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { ORDERS_EDITS } from "./orders-edits.js";
import { buildEmptyLevel, pedestrianAt, placeList, vehicleAt } from "../../test-support/game-level.js";
import { readTaskBytes, writeTask, writeTaskList } from "../../test-support/tasks.js";

const PED_8_LINK = 32776 + 8 * 92 - 32774;
const VEHICLE_3_LINK = 56328 + 3 * 42 - 32774;
const MAP = { xSize: 128, ySize: 12, zSize: 96 };
const context = (selection = null) => ({ selection, map: MAP, animation: null, tileTypes: null });

// Record 0: attack. Player 2: list 3 -> 5 -> 6 (walk, wait 50, kill pedestrian 8). Pedestrian 16 is the first agent of player 2.
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 10, 20, [pedestrianAt(8), vehicleAt(3)], [1, 2]);
  placeList(bytes, 30, 40, [pedestrianAt(16)], [1]);
  placeList(bytes, 50, 60, [pedestrianAt(9)], [1]);
  bytes[pedestrianAt(16) + 28] = 2;
  bytes[pedestrianAt(9) + 28] = 2;
  writeTask(bytes, 0, { kind: 3 });
  writeTaskList(bytes, [3, 5, 6], 2, [{ kind: 1, second: 3, a: 71 * 256 + 60, b: 40 * 256 + 52, c: 256 }, { kind: 7, a: 50 }, { kind: 8, a: PED_8_LINK }]);

  return bytes;
};

const run = (type, args, selection) => ORDERS_EDITS[type].plan(buildLevel(), args, context(selection));

describe("the edits of the orders", () => {
  it("has these edit types, each with a verb for the notice", () => {
    assert.deepEqual(Object.keys(ORDERS_EDITS), [
      "order-value", "order-tile", "order-position", "order-entity", "order-kind", "order-add", "order-remove", "order-move",
      "order-list-player", "order-list-create", "order-list-delete",
    ]);
    assert.equal(Object.values(ORDERS_EDITS).every(({ verb, plan }) => typeof verb === "string" && verb.length > 0 && typeof plan === "function"), true);
    assert.equal(ORDERS_EDITS["order-add"].verb, "add an order");
  });

  it("changes the number of an order, and returns the level that came in with the reason of a refusal", () => {
    const level = buildLevel();
    const changed = ORDERS_EDITS["order-value"].plan(level, { index: 5, value: 200 }, context());

    assert.equal(changed.reason, null);
    assert.equal(changed.level[114090 + 15 * 5 + 9], 200);

    const refused = ORDERS_EDITS["order-value"].plan(level, { index: 5, value: 0 }, context());

    assert.equal(refused.reason, "the decisions must be a whole number from 1 to 32767");
    assert.equal(refused.level, level);
  });

  it("returns the level that came in when the value is the value of the file", () => {
    const level = buildLevel();

    assert.equal(ORDERS_EDITS["order-value"].plan(level, { index: 5, value: 50 }, context()).level, level);
  });

  it("reads a typed tile as column, row, level and writes the centre of the tile at the bottom of the level", () => {
    const { level, reason } = run("order-tile", { index: 3, text: " 12,34 , 5" });

    assert.equal(reason, null);
    assert.deepEqual(readTaskBytes(level, 3).slice(9), [0x80, 12, 0x80, 34, 0x80, 2]);
  });

  it("reads the same tile with spaces, and keeps the level of the order for two numbers", () => {
    const typed = run("order-tile", { index: 3, text: "12,34,5" }).level;

    assert.deepEqual(run("order-tile", { index: 3, text: "12 34 5" }).level, typed);
    assert.deepEqual(readTaskBytes(run("order-tile", { index: 3, text: "12, 34" }).level, 3).slice(9), [0x80, 12, 0x80, 34, 0, 1]);
  });

  it("refuses a text that is not a tile, and a tile outside the map of the level", () => {
    assert.equal(run("order-tile", { index: 3, text: "12" }).reason, "type a column, a row and a level, such as 71, 40, 2");
    assert.equal(run("order-tile", { index: 3, text: "a, b, c" }).reason, "type a column, a row and a level, such as 71, 40, 2");
    assert.equal(run("order-tile", { index: 3, text: "12, 96, 2" }).reason, "the position is outside the map");
    assert.equal(run("order-tile", { index: 3, text: "12, 95, 13" }).reason, "the position is outside the map");
    assert.equal(run("order-tile", { index: 3, text: "12, 95, 12" }).reason, null);
  });

  it("writes the dragged position of a walk order in entity units, as whole numbers", () => {
    const { level, reason } = run("order-position", { index: 3, position: { tileI: 999.6, tileJ: 2000.6, tileK: 384 } });

    assert.equal(reason, null);
    assert.deepEqual(readTaskBytes(level, 3).slice(9), [0xe8, 3, 0xd1, 7, 0x80, 1]);
    assert.equal(run("order-position", { index: 3, position: { tileI: 128 * 256, tileJ: 0, tileK: 0 } }).reason, "the position is outside the map");
    assert.equal(run("order-position", { index: 5, position: { tileI: 1, tileJ: 2, tileK: 0 } }).reason, "the decisions must be a whole number from 1 to 32767");
  });

  it("makes the selected entity the target of an order, with the kind check", () => {
    assert.equal(run("order-entity", { index: 6 }, null).reason, "select an entity with the Entities tool first");
    assert.equal(run("order-entity", { index: 6 }, { kind: "vehicle", index: 3 }).reason, "the target of this order must be a pedestrian");

    const { level, reason } = run("order-entity", { index: 6 }, { kind: "pedestrian", index: 16 });

    assert.equal(reason, null);
    assert.equal(level[114090 + 15 * 6 + 9] | (level[114090 + 15 * 6 + 10] << 8), 32776 + 16 * 92 - 32774);
  });

  it("adds an order to a list: a walk order starts at the first agent of the player of the list", () => {
    const { level, reason } = run("order-add", { first: 3, id: "walk" });

    assert.equal(reason, null);
    assert.deepEqual(readTaskBytes(level, 1), [0, 0, 6, 0, 0, 2, 0, 1, 3, 0x80, 30, 0x80, 40, 128, 0]);
  });

  it("adds a walk order at the position of the edit when it has one", () => {
    const { level } = run("order-add", { first: 3, id: "walk", position: { tileI: 513, tileJ: 258, tileK: 256 } });

    assert.deepEqual(readTaskBytes(level, 1).slice(9), [1, 2, 2, 1, 0, 1]);
  });

  it("adds an entity order with the selected entity, and refuses it with no fitting selection", () => {
    assert.equal(run("order-add", { first: 3, id: "destroy" }).reason, "select an entity with the Entities tool first");
    assert.equal(run("order-add", { first: 3, id: "destroy" }, { kind: "pedestrian", index: 8 }).reason, "the target of this order must be a vehicle");

    const { level } = run("order-add", { first: 3, id: "destroy" }, { kind: "vehicle", index: 3 });

    assert.deepEqual(readTaskBytes(level, 1).slice(7, 11), [10, 0, VEHICLE_3_LINK & 255, VEHICLE_3_LINK >> 8]);
  });

  it("refuses an order that the menu does not have, such as the empty entry of the menu", () => {
    assert.equal(run("order-add", { first: 3, id: "" }).reason, "the editor does not offer this order");
    assert.equal(run("order-add", { first: 99, id: "wait" }).reason, "the record is free");
    assert.equal(run("order-add", { first: 500, id: "wait" }).reason, "it is not a task record");
  });

  it("removes and moves an order", () => {
    assert.deepEqual(readTaskBytes(run("order-remove", { index: 5 }).level, 5), Array(15).fill(0));
    assert.equal(run("order-remove", { index: 0 }).reason, "record 0 is the default order");
    assert.deepEqual(readTaskBytes(run("order-move", { index: 5, direction: -1 }).level, 3).slice(7, 10), [7, 0, 50]);
    assert.equal(run("order-move", { index: 3, direction: -1 }).reason, "it is the first order of its list");
  });

  it("changes the player of a list, creates a list for the player 255 and deletes a list", () => {
    assert.deepEqual([3, 5, 6].map((index) => run("order-list-player", { first: 3, player: 1 }).level[114090 + 15 * index + 5]), [1, 1, 1]);
    assert.equal(run("order-list-player", { first: 3, player: 9 }).reason, "the player must be 1 to 7 for one computer player, or 255 for each computer player");
    assert.deepEqual(readTaskBytes(run("order-list-create", { id: "wait" }).level, 1), [0, 0, 0, 0, 0, 255, 0, 7, 0, 10, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(run("order-list-delete", { first: 3 }).level, 6), Array(15).fill(0));
    assert.equal(run("order-list-delete", { first: 5 }).reason, "it is not the first record of a list");
  });

  it("creates a list that starts with a walk order at the first agent of player 1", () => {
    const { level, reason } = run("order-list-create", { id: "walk" });

    assert.equal(reason, null);
    assert.deepEqual(readTaskBytes(level, 1).slice(9), [0x80, 50, 0x80, 60, 128, 0]);
  });

  it("replaces the default order, and gives a walk order of record 0 the first agent of player 1", () => {
    assert.deepEqual(readTaskBytes(run("order-kind", { index: 0, id: "wait" }).level, 0), [0, 0, 0, 0, 0, 255, 0, 7, 0, 10, 0, 0, 0, 0, 0]);
    assert.deepEqual(readTaskBytes(run("order-kind", { index: 0, id: "walk" }).level, 0).slice(7), [1, 3, 0x80, 50, 0x80, 60, 128, 0]);
    assert.equal(run("order-kind", { index: 0, id: "kill" }).reason, "select an entity with the Entities tool first");
  });

  it("starts a walk order at the selected entity when the player has no agent", () => {
    const level = placeList(buildEmptyLevel(), 10, 20, [pedestrianAt(30)], [1]);
    writeTask(level, 0, { kind: 3 });
    const made = ORDERS_EDITS["order-list-create"].plan(level, { id: "walk" }, context({ kind: "pedestrian", index: 30 }));

    assert.equal(made.reason, null);
    assert.deepEqual(readTaskBytes(made.level, 1).slice(7), [1, 3, 0x80, 10, 0x80, 20, 128, 0]);
  });

  it("refuses a walk order when the player has no agent and the edit has no position", () => {
    const level = buildEmptyLevel();
    writeTask(level, 0, { kind: 3 });

    assert.equal(ORDERS_EDITS["order-list-create"].plan(level, { id: "walk" }, context()).reason, "the order needs a position: this player has no agent, so select an entity to start the walk there");
  });
});
