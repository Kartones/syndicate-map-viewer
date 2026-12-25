import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { enterVehicle, readOccupants, readSeat } from "../../parsers/game-occupants.js";
import { objectAt, placeList, readUint16, writeUint16 } from "../../test-support/game-level.js";
import { buildSeatLevel } from "../../test-support/occupants.js";
import { SEAT_EDITS, checkLeaveNear } from "./seat-edits.js";

const P10 = { kind: "pedestrian", index: 10 };
const P11 = { kind: "pedestrian", index: 11 };
const V1 = { kind: "vehicle", index: 1 };
const MAP = { xSize: 128, ySize: 12, zSize: 96 };
const OBJECT_TYPE = 5;

const context = (selection, map = MAP) => ({ selection, map, animation: null, tileTypes: null });
const enter = (level, args, selection) => SEAT_EDITS["seat-enter"].plan(level, args, context(selection));
const leave = (level, args, selection, map) => SEAT_EDITS["seat-leave"].plan(level, args, context(selection, map));
const withDriver = () => enterVehicle(buildSeatLevel(), P10, V1);
const readPlace = (bytes, offset) => [4, 6, 8].map((field) => readUint16(bytes, offset + field));

// Makes the list of a tile start wrongly: its first entity has a previous link, so nothing can go there
const blockTile = (bytes, column, row, slot) => {
  placeList(bytes, column, row, [objectAt(slot)], [OBJECT_TYPE]);
  writeUint16(bytes, objectAt(slot) + 2, 2);

  return bytes;
};

describe("the edit seat-enter", () => {
  it("puts the selected pedestrian in the vehicle of the list, and keeps the pedestrian selected", () => {
    const level = buildSeatLevel();
    const result = enter(level, { vehicle: "1" }, P10);

    assert.equal(result.reason, null);
    assert.deepEqual(result.selection, P10);
    assert.deepEqual(readSeat(result.level, P10), { vehicle: V1, role: "driver", isSound: true });
    assert.deepEqual(result.level, enterVehicle(level, P10, V1));
  });

  it("names the edit in the notice", () => {
    assert.equal(SEAT_EDITS["seat-enter"].verb, "put the pedestrian in the vehicle");
    assert.equal(SEAT_EDITS["seat-leave"].verb, "take the pedestrian out of the vehicle");
    assert.deepEqual(Object.keys(SEAT_EDITS), ["seat-enter", "seat-leave"]);
  });

  it("needs a selected pedestrian and a vehicle of the list", () => {
    const level = buildSeatLevel();

    assert.deepEqual(enter(level, { vehicle: 1 }, null), { level, reason: "select a pedestrian with the Entities tool first" });
    assert.deepEqual(enter(level, { vehicle: 1 }, V1), { level, reason: "select a pedestrian with the Entities tool first" });
    assert.deepEqual(enter(level, { vehicle: "" }, P10), { level, reason: "select a vehicle of the list" });
    assert.deepEqual(enter(level, { vehicle: "1.5" }, P10), { level, reason: "select a vehicle of the list" });
  });

  it("gives the level that came in and the reason of the parser when it refuses", () => {
    const level = withDriver();

    assert.deepEqual(enter(level, { vehicle: 1 }, P10), { level, reason: "it is inside vehicle 1 already" });
    assert.deepEqual(enter(level, { vehicle: 9 }, P11), { level, reason: "vehicle 9 is not in use" });
  });
});

describe("the edit seat-leave", () => {
  it("takes the selected pedestrian to the tile next to the vehicle along the columns, at the altitude of the vehicle", () => {
    const result = leave(withDriver(), {}, P10);

    assert.equal(result.reason, null);
    assert.deepEqual(result.selection, P10);
    assert.deepEqual(readPlace(result.level, 33696), [1920, 1152, 128]);
    assert.equal(readSeat(result.level, P10), null);
  });

  it("takes the pedestrian of the edit out when a vehicle is selected, and selects that pedestrian", () => {
    const level = enterVehicle(withDriver(), P11, V1);
    const result = leave(level, { pedestrian: 11 }, V1);

    assert.equal(result.reason, null);
    assert.deepEqual(result.selection, P11);
    assert.deepEqual(readOccupants(result.level, V1), { driver: P10, passengers: [], isSound: true });
  });

  it("tries the four tiles next to the vehicle in the order of a clone: column +, row +, column -, row -", () => {
    const first = blockTile(withDriver(), 7, 4, 0);
    const second = blockTile(first.slice(), 6, 5, 1);
    const third = blockTile(second.slice(), 5, 4, 2);

    assert.deepEqual(readPlace(leave(first, {}, P10).level, 33696), [1664, 1408, 128]);
    assert.deepEqual(readPlace(leave(second, {}, P10).level, 33696), [1408, 1152, 128]);
    assert.deepEqual(readPlace(leave(third, {}, P10).level, 33696), [1664, 896, 128]);
  });

  it("gives the reason of the first tile when no tile next to the vehicle accepts the pedestrian", () => {
    const level = blockTile(blockTile(blockTile(blockTile(withDriver(), 7, 4, 0), 6, 5, 1), 5, 4, 2), 6, 3, 3);
    const smallMap = { xSize: 7, ySize: 12, zSize: 96 };

    assert.deepEqual(leave(level, {}, P10), { level, reason: "the entity list of the target tile has broken links" });
    assert.deepEqual(leave(level, {}, P10, smallMap), { level, reason: "the position is outside the map" });
    assert.equal(checkLeaveNear(level, P10, MAP), "the entity list of the target tile has broken links");
    assert.equal(checkLeaveNear(withDriver(), P10, MAP), null);
  });

  it("refuses with no pedestrian to take out, and a pedestrian that is not inside a vehicle", () => {
    const level = buildSeatLevel();

    assert.deepEqual(leave(level, {}, null), { level, reason: "select a pedestrian with the Entities tool first" });
    assert.deepEqual(leave(level, {}, V1), { level, reason: "select a pedestrian with the Entities tool first" });
    assert.deepEqual(leave(level, {}, P10), { level, reason: "it is not inside a vehicle" });
    assert.equal(checkLeaveNear(level, P10, MAP), "it is not inside a vehicle");
  });
});
