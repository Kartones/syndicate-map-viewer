import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, linkTo, listChangedPositions, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import { OBJECTIVES_EDITS } from "./objectives-edits.js";
import { describeObjectivesOverlay, describeObjectivesPanel } from "./objectives-panel.js";

const MAP = { xSize: 128, ySize: 12, zSize: 96 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };
const RED = [1, 0.2, 0.2];

/*
  Objective 0 (113970): type 2, target pedestrian 0. Objective 1 (113984): type 16 at 5644, 12164, 256, which is
  tile 22, 47, level 2. Tile (3, 2) holds pedestrian 0, pedestrian 1 and vehicle 1 at 896, 640, 128.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [pedestrianAt(0), pedestrianAt(1), vehicleAt(1)], [1, 1, 2]);
  writeUint16(bytes, 113974, 2);
  writeUint16(bytes, 113976, linkTo(pedestrianAt(0)));
  writeUint16(bytes, 113988, 16);
  [5644, 12164, 256].forEach((value, position) => writeUint16(bytes, 113992 + position * 2, value));

  return bytes;
};

const contextOf = (level, selection = null) => ({ selection, map: MAP, animation: null, tileTypes: null, loaded: level });
const describe_ = (level, selection) => describeObjectivesPanel(level, contextOf(level, selection));
const plan = (level, type, args, selection = null) => OBJECTIVES_EDITS[type].plan(level, args, contextOf(level, selection));
const controlsOf = (item) => Object.fromEntries(item.controls.map((control) => [control.id, control]));

describe("describeObjectivesPanel", () => {
  const panel = describe_(buildLevel());
  const [kill, place] = panel.sections[0].items;

  it("has one item for each objective, with its type, its target and the rule that completes it", () => {
    assert.equal(panel.sections.length, 1);
    assert.deepEqual([kill.text, kill.target, kill.notes], ["1. type 2, kill a pedestrian: pedestrian 0", { ref: { kind: "pedestrian", index: 0 } }, ["Complete when the target is dead."]]);
    assert.equal(place.text, "2. type 16, go to a place: tile 22, 47, level 2");
    assert.deepEqual(place.target, { position: { tileI: 5644, tileJ: 12164, tileK: 256 } });
    assert.deepEqual([panel.notes, panel.warnings, kill.warnings, kill.mark], [[], [], [], null]);
  });

  it("has a type selector with the 9 types of the game code", () => {
    const type = controlsOf(kill)["objective-0-type"];

    assert.deepEqual([type.kind, type.label, type.value, type.edit, type.valueName], ["select", "Type", 2, { type: "objective-type", index: 0 }, "objectiveType"]);
    assert.deepEqual(type.options.map(({ value }) => value), [1, 2, 3, 5, 10, 11, 14, 15, 16]);
    assert.equal(type.options[8].text, "16: go to a place");
  });

  it("keeps a stored type with no handler in the selector", () => {
    const bytes = buildLevel();

    writeUint16(bytes, 113974, 4);

    const [item] = describe_(bytes).sections[0].items;

    assert.deepEqual(controlsOf(item)["objective-0-type"].options[0], { value: 4, text: "4: no handler in the game code" });
    assert.equal(item.text, "1. type 4, type 4: pedestrian 0");
    assert.equal(controlsOf(item)["objective-0-target"].label, "Set target");
    assert.deepEqual(item.warnings, ["Objective 1 has the type 4, which has no handler in the game code, so it never completes."]);
  });

  it("has a Set target button for a type that names an entity, with the reason when the selection does not fit", () => {
    const controls = (selection) => controlsOf(describe_(buildLevel(), selection).sections[0].items[0])["objective-0-target"];

    assert.deepEqual([controls(null).kind, controls(null).label, controls(null).edit], ["button", "Set target", { type: "objective-target", index: 0 }]);
    assert.equal(controls(null).reason, "select an entity with the Entities tool first");
    assert.equal(controls(null).hint, "Set target is not possible: select an entity with the Entities tool first.");
    assert.equal(controls(PEDESTRIAN_1).reason, null);
    assert.match(controls(PEDESTRIAN_1).hint, /^Make the selected entity the target of this objective\./);
    assert.equal(controls(VEHICLE_1).reason, "the target of the objective is a pedestrian");
    assert.equal(controlsOf(place)["objective-1-target"], undefined);
  });

  it("has a tile field, Use selected and Click the map for a go to a place objective", () => {
    const controls = controlsOf(place);

    assert.deepEqual(Object.keys(controls), ["objective-1-type", "objective-1-place", "objective-1-use-selected", "objective-1-pick", "objective-1-up", "objective-1-down", "objective-1-remove"]);
    assert.deepEqual(
      [controls["objective-1-place"].kind, controls["objective-1-place"].value, controls["objective-1-place"].edit, controls["objective-1-place"].valueName],
      ["text", "22, 47, 2", { type: "objective-position", index: 1 }, "text"]
    );
    assert.deepEqual(controls["objective-1-use-selected"].edit, { type: "objective-position", index: 1, fromSelection: true });
    assert.equal(controls["objective-1-use-selected"].reason, "select an entity with the Entities tool first");
    assert.deepEqual([controls["objective-1-pick"].picks, controls["objective-1-pick"].label, controls["objective-1-pick"].edit], [true, "Click the map", { type: "objective-position", index: 1 }]);
    assert.equal(controlsOf(kill)["objective-0-place"], undefined);
    assert.equal(controlsOf(describe_(buildLevel(), VEHICLE_1).sections[0].items[1])["objective-1-use-selected"].reason, null);
  });

  it("has Up, Down and Remove, with the reason at the ends of the list", () => {
    const [first, last] = [controlsOf(kill), controlsOf(place)];

    assert.deepEqual([first["objective-0-up"].reason, first["objective-0-down"].reason], ["it is the first objective", null]);
    assert.deepEqual([last["objective-1-up"].reason, last["objective-1-down"].reason], [null, "it is the last objective"]);
    assert.deepEqual(first["objective-0-down"].edit, { type: "objective-move", index: 0, delta: 1 });
    assert.deepEqual(last["objective-1-up"].edit, { type: "objective-move", index: 1, delta: -1 });
    assert.deepEqual([first["objective-0-remove"].label, first["objective-0-remove"].edit, first["objective-0-remove"].reason], ["Remove", { type: "objective-remove", index: 0 }, null]);
    assert.equal(first["objective-0-up"].hint, "Up is not possible: it is the first objective.");
  });

  it("has a menu that adds an objective, and it is disabled with 8 objectives", () => {
    const [add] = panel.sections[0].controls;

    assert.deepEqual([add.id, add.kind, add.value, add.edit, add.valueName, add.reason], ["objective-add", "select", "", { type: "objective-add" }, "objectiveType", null]);
    assert.deepEqual(add.options.slice(0, 2), [{ value: "", text: "Add an objective..." }, { value: 1, text: "1: persuade a pedestrian" }]);
    assert.equal(add.options.length, 10);

    const full = [1, 2, 3, 4, 5, 6].reduce((level) => plan(level, "objective-add", { objectiveType: 11 }).level, buildLevel());

    assert.equal(describe_(full).sections[0].controls[0].reason, "the level has 8 objectives, the most that the game reads");
    assert.equal(describe_(full).sections[0].controls[0].hint, "Add is not possible: the level has 8 objectives, the most that the game reads.");
  });

  it("shows the warnings of the game code on the objective, and the one of an empty list on the panel", () => {
    const swapped = plan(buildLevel(), "objective-move", { index: 0, delta: 1 }).level;
    const empty = describe_(buildEmptyLevel());

    assert.deepEqual(describe_(swapped).sections[0].items[0].warnings, [
      "Objective 1 (go to a place) is not the last objective. From the game code, the game checks it only when each earlier objective is complete, so it must be the last one.",
    ]);
    assert.deepEqual(empty.notes, ["This level has no objective."]);
    assert.deepEqual(empty.warnings, ["The level has no objective. From the game code, the 8 entries then get the status 1 and the mission succeeds at once."]);
    assert.deepEqual(empty.sections[0].items, []);
  });

  it("says no target and no position for a new objective", () => {
    const added = plan(plan(buildEmptyLevel(), "objective-add", { objectiveType: 14 }).level, "objective-add", { objectiveType: 16 }).level;
    const items = describe_(added).sections[0].items;

    assert.deepEqual(items.map(({ text, target }) => [text, target]), [["1. type 14, destroy a vehicle: no target", null], ["2. type 16, go to a place: no position", null]]);
    assert.equal(controlsOf(items[1])["objective-1-place"].value, "");
    assert.deepEqual(items[0].warnings, ["Objective 1 (destroy a vehicle) has no target."]);
  });

  it("is plain data", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel);
  });
});

describe("describeObjectivesOverlay", () => {
  it("draws a red ring on the target of each objective and on the place of type 16, with a marker to drag the place", () => {
    const overlay = describeObjectivesOverlay(buildLevel(), contextOf(buildLevel()));

    assert.deepEqual(overlay.rings, [
      { position: { tileI: 896, tileJ: 640, tileK: 128 }, color: RED },
      { position: { tileI: 5644, tileJ: 12164, tileK: 256 }, color: RED },
    ]);
    assert.deepEqual(overlay.markers, [
      { position: { tileI: 5644, tileJ: 12164, tileK: 256 }, color: RED, isOnTop: true, edit: { type: "objective-position", index: 1 } },
    ]);
    assert.deepEqual(overlay.lines, []);
  });

  it("draws nothing for an objective with no target, with no position or with a target slot that is not in use", () => {
    const bytes = plan(plan(buildLevel(), "objective-add", { objectiveType: 14 }).level, "objective-type", { index: 1, objectiveType: 10 }).level;

    writeUint16(bytes, 113976, linkTo(pedestrianAt(9)));

    assert.deepEqual(describeObjectivesOverlay(bytes, contextOf(bytes)), { lines: [], markers: [], rings: [] });
  });
});

describe("OBJECTIVES_EDITS", () => {
  const level = buildLevel();

  it("adds, removes and moves an objective", () => {
    const added = plan(level, "objective-add", { objectiveType: "11" });

    assert.equal(added.reason, null);
    assert.equal(added.level[113998 + 4], 11);
    assert.deepEqual(plan(added.level, "objective-remove", { index: 2 }).level, level);
    assert.equal(plan(level, "objective-move", { index: 0, delta: 1 }).level[113974], 16);
    assert.deepEqual(["objective-add", "objective-remove", "objective-move"].map((type) => OBJECTIVES_EDITS[type].verb), ["add an objective", "remove the objective", "move the objective"]);
  });

  it("gives the reason of a refused edit and keeps the level", () => {
    const refusals = [
      plan(level, "objective-add", { objectiveType: 4 }),
      plan(level, "objective-add", { objectiveType: "" }),
      plan(level, "objective-remove", { index: 5 }),
      plan(level, "objective-move", { index: 0, delta: -1 }),
      plan(level, "objective-type", { index: 0, objectiveType: 7 }),
      plan(level, "objective-target", { index: 0 }),
      plan(level, "objective-target", { index: 0 }, VEHICLE_1),
      plan(level, "objective-position", { index: 0, text: "5, 5, 1" }),
      plan(level, "objective-position", { index: 1, text: "200, 5, 1" }),
      plan(level, "objective-position", { index: 1, text: "here" }),
      plan(level, "objective-position", { index: 1, text: "5" }),
      plan(level, "objective-position", { index: 1, text: "5, 6, 1, 2" }),
      plan(level, "objective-position", { index: 1, fromSelection: true }),
    ];

    assert.deepEqual(refusals.map(({ reason }) => reason), [
      "the game code has no handler for the objective type 4",
      "the game code has no handler for the objective type NaN",
      "it is not an objective of the level",
      "it is the first objective",
      "the game code has no handler for the objective type 7",
      "select an entity with the Entities tool first",
      "the target of the objective is a pedestrian",
      "only an objective of type 16 has a position",
      "the position is outside the map",
      "type a column, a row and a level, such as 71, 40, 2",
      "type a column, a row and a level, such as 71, 40, 2",
      "type a column, a row and a level, such as 71, 40, 2",
      "select an entity with the Entities tool first",
    ]);
    assert.ok(refusals.every((refusal) => refusal.level === level));
  });

  it("changes the type from the text of the selector, and sets the target to the selected entity", () => {
    assert.deepEqual(listChangedPositions(level, plan(level, "objective-type", { index: 0, objectiveType: "3" }).level), [113974]);
    assert.deepEqual(listChangedPositions(level, plan(level, "objective-target", { index: 0 }, PEDESTRIAN_1).level), [113976]);
    assert.equal(plan(level, "objective-type", { index: 0, objectiveType: 2 }).level, level);
  });

  it("sets the place from a typed tile: the centre of the tile at the bottom of the level", () => {
    const moved = plan(level, "objective-position", { index: 1, text: " 71,40 , 3 " }).level;

    assert.deepEqual([readPlace(moved, 0), readPlace(moved, 1), readPlace(moved, 2)], [71 * 256 + 128, 40 * 256 + 128, 384]);
  });

  it("keeps the level of the place when the text has only a column and a row", () => {
    const moved = plan(level, "objective-position", { index: 1, text: "71 40" }).level;

    assert.deepEqual([readPlace(moved, 0), readPlace(moved, 1), readPlace(moved, 2)], [18304, 10368, 256]);
  });

  it("sets the place from the selected entity and from a point of the map, with the altitude at the bottom of its level", () => {
    const fromEntity = plan(level, "objective-position", { index: 1, fromSelection: true }, VEHICLE_1).level;
    const fromMap = plan(level, "objective-position", { index: 1, position: { tileI: 1000, tileJ: 2000, tileK: 300 } }).level;

    assert.deepEqual([readPlace(fromEntity, 0), readPlace(fromEntity, 1), readPlace(fromEntity, 2)], [896, 640, 128]);
    assert.deepEqual([readPlace(fromMap, 0), readPlace(fromMap, 1), readPlace(fromMap, 2)], [1000, 2000, 256]);
    assert.equal(plan(level, "objective-position", { index: 1, position: { tileI: 1000, tileJ: 96 * 256, tileK: 0 } }).reason, "the position is outside the map");
  });
});

function readPlace(bytes, axis) {
  return bytes[113992 + axis * 2] | (bytes[113993 + axis * 2] << 8);
}
