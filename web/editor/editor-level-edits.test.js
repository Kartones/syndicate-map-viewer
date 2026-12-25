import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { buildAnimation } from "../../test-support/animation.js";
import {
  armPedestrian,
  buildEmptyLevel,
  pedestrianAt,
  placeList,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../../test-support/game-level.js";
import {
  EVENT_ACTION,
  EVENT_ENTITY_SELECT,
  EVENT_FIELD,
  EVENT_HOVER,
  EVENT_KIND_SHOWN,
  EVENT_OBJECTIVE_TARGET,
  EVENT_POINTER_DOWN,
  EVENT_POINTER_MOVE,
  EVENT_POINTER_UP,
  EVENT_SCENE,
  EVENT_SCRIPTS_SHOWN,
  EVENT_WEAPON_GIVE,
  EVENT_WEAPON_REMOVE,
  createEditorState,
  updateEditor,
} from "./editor-state.js";
import { describeEditor } from "./editor-view.js";

const TILE_PIXELS = 64 * 48;
const OPAQUE_PIXEL = { transparent: false };
const CONTEXT = { tileOpacity: [new Uint8Array(TILE_PIXELS), new Uint8Array(TILE_PIXELS).fill(1)], eraseTile: 0 };
const FRAME = { width: 4, height: 3, originX: -2, originY: -3, pixels: new Array(12).fill(OPAQUE_PIXEL) };
const FRAMES = new Map([[7, FRAME], [609, FRAME], [625, FRAME]]);

const PEDESTRIAN = { kind: "pedestrian", index: 0 };
const VEHICLE_0 = { kind: "vehicle", index: 0 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };

/*
  A map of 4 x 4 columns and 2 levels, and a level with:
  - pedestrian 0 on tile (1, 3) at 384, 896, 128: its frame is at the pixels x 94..97, y 77..79. It walks to
    direction 2 (orientation 64, animation 100 + 8 + 2, frame 609), has health 16 and carries the weapons 4 (uzi)
    and 6 (pistol), which are before it in the list of the tile.
  - its script: entry 1 walks to the half tile x 4, z 2 on level 1, whose marker is at the pixel 192, 56, and
    entry 2 has the type 8 at x 6, z 2, whose marker is at the pixel 224, 72.
  - vehicle 0 on tile (1, 1) and vehicle 1 on tile (2, 2), whose frame is at the pixels x 158..161, y 77..79.
  - objective 0: type 14, vehicle 0.
*/
const ON_PEDESTRIAN = [95, 78];
const ON_VEHICLE_1 = [159, 78];
const ON_WALK_MARKER = [192, 56];
const ON_OTHER_MARKER = [224, 72];

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 1, 3, [weaponAt(6), weaponAt(4), pedestrianAt(0)], [4, 4, 1]);
  placeList(bytes, 1, 1, [vehicleAt(0)], [2]);
  placeList(bytes, 2, 2, [vehicleAt(1)], [2]);
  armPedestrian(bytes, 32776, [71160, 71232]);
  bytes[71160 + 25] = 5;
  bytes[71232 + 25] = 2;
  [[14, 100], [16, 609], [18, 110], [20, 16], [26, 64], [38, 8], [40, 8]].forEach(([field, value]) => writeUint16(bytes, 32776 + field, value));
  [71160, 71232].forEach((offset) => writeUint16(bytes, offset + 26, 64));
  [vehicleAt(0), vehicleAt(1)].forEach((offset) => writeUint16(bytes, offset + 16, 7));
  writeScriptStep(bytes, 1, { next: 16, x: 4, z: 2, level: 1, type: 1 });
  writeScriptStep(bytes, 2, { x: 6, z: 2, level: 1, type: 8 });
  writeUint16(bytes, 113974, 14);
  writeUint16(bytes, 113974 + 2, 23554);

  return bytes;
};

const buildScene = () => ({
  mapName: "MAP01.DAT",
  levelName: "GAME01.DAT",
  map: new TileMap(4, 2, 4, Array.from({ length: 16 }, () => [1, 0])),
  level: buildLevel(),
  composedFrames: FRAMES,
  animation: buildAnimation(),
});

const at = ([pixelX, pixelY]) => ({ x: pixelX + 0.5, y: -pixelY - 0.5 });

const run = (state, events) =>
  events.reduce(
    (result, event) => {
      const next = updateEditor(result.state, event, CONTEXT);

      return { state: next.state, effects: [...result.effects, ...next.effects] };
    },
    { state, effects: [] }
  );

const action = (type, fields = {}) => ({ type: EVENT_ACTION, action: { type, ...fields } });
const press = (pixel) => ({ type: EVENT_POINTER_DOWN, point: at(pixel), button: 0, isSpaceDown: false });
const move = (pixel) => ({ type: EVENT_POINTER_MOVE, point: at(pixel) });
const RELEASE = { type: EVENT_POINTER_UP };
const select = (ref) => ({ type: EVENT_ENTITY_SELECT, ref });
const UNDO = action("undo");
const REDO = action("redo");

const start = () => run(createEditorState(1), [{ type: EVENT_SCENE, scene: buildScene() }]).state;
const withPedestrian = () => run(start(), [select(PEDESTRIAN)]).state;
const view = (state) => describeEditor(state, CONTEXT, null);
const pedestrianOf = (state) => view(state).entities.find((entity) => entity.kind === "pedestrian");
const undoSteps = (state) => state.history.past.length;

describe("a click on an entity in a panel", () => {
  it("selects the entity with the Entities tool and asks the page to centre the view on it", () => {
    const { state, effects } = run(start(), [select(VEHICLE_1)]);

    assert.deepEqual(state.selection, VEHICLE_1);
    assert.equal(state.tool, "entities");
    assert.deepEqual(effects, [{ type: "centre", position: { tileI: 640, tileJ: 640, tileK: 128 } }]);
  });

  it("refuses an entity that is not shown: it gives the reason, selects nothing and does not move the view", () => {
    const hidden = run(start(), [{ type: EVENT_KIND_SHOWN, kind: "vehicle", isShown: false }]).state;

    const { state, effects } = run(hidden, [select(VEHICLE_1)]);

    assert.equal(state.selection, null);
    assert.equal(state.notice, "Cannot select vehicle 1: it is not shown. Show its kind and its level first.");
    assert.deepEqual(effects, []);
  });
});

describe("a change of a field of the selected entity", () => {
  it("turns the pedestrian and its picture in one undo step", () => {
    const turned = run(withPedestrian(), [{ type: EVENT_FIELD, field: "direction", value: 192 }]).state;

    assert.deepEqual([pedestrianOf(turned).orientation, pedestrianOf(turned).currentAnim, pedestrianOf(turned).currentFrame], [192, 114, 625]);
    assert.equal(undoSteps(turned), 1);
    assert.deepEqual(turned.selection, PEDESTRIAN);
    assert.equal(view(turned).history.isDirty, true);
  });

  it("goes back with undo and comes again with redo", () => {
    const turned = run(withPedestrian(), [{ type: EVENT_FIELD, field: "direction", value: 192 }]).state;
    const undone = run(turned, [UNDO]).state;

    assert.deepEqual([pedestrianOf(undone).orientation, pedestrianOf(undone).currentFrame], [64, 609]);
    assert.equal(view(undone).history.isDirty, false);
    assert.equal(pedestrianOf(run(undone, [REDO]).state).orientation, 192);
  });

  it("writes the health, and shows it in the panel", () => {
    const hurt = run(withPedestrian(), [{ type: EVENT_FIELD, field: "health", value: 3 }]).state;

    assert.equal(view(hurt).panels.entity.health.value, 3);
    assert.equal(undoSteps(hurt), 1);
  });

  it("refuses a value outside the range: the notice gives the reason and nothing changes", () => {
    const before = withPedestrian();

    const refused = run(before, [{ type: EVENT_FIELD, field: "health", value: 21 }]).state;

    assert.equal(refused.notice, "Cannot change pedestrian 0: the health of a pedestrian must be a whole number from -13 to 20");
    assert.equal(refused.history, before.history);
  });

  it("makes no undo step for the value that the field has, and does nothing with no selection", () => {
    const same = run(withPedestrian(), [{ type: EVENT_FIELD, field: "direction", value: 64 }]).state;
    const none = run(start(), [{ type: EVENT_FIELD, field: "direction", value: 0 }]).state;

    assert.equal(undoSteps(same), 0);
    assert.equal(undoSteps(none), 0);
  });
});

describe("the weapons of the selected pedestrian", () => {
  const weaponsOf = (state) => view(state).panels.weapons.items.map(({ index }) => index);

  it("gets one more weapon, in one undo step, and the pedestrian stays selected", () => {
    const given = run(withPedestrian(), [{ type: EVENT_WEAPON_GIVE, subtype: 5 }]).state;

    assert.deepEqual(weaponsOf(given), [4, 6, 0]);
    assert.equal(view(given).panels.weapons.items[2].text, "Weapon 0: uzi, ammunition 0");
    assert.deepEqual(given.selection, PEDESTRIAN);
    assert.equal(undoSteps(given), 1);
    assert.deepEqual(weaponsOf(run(given, [UNDO]).state), [4, 6]);
  });

  it("loses a weapon, in one undo step", () => {
    const removed = run(withPedestrian(), [{ type: EVENT_WEAPON_REMOVE, index: 4 }]).state;

    assert.deepEqual(weaponsOf(removed), [6]);
    assert.equal(undoSteps(removed), 1);
    assert.deepEqual(weaponsOf(run(removed, [UNDO]).state), [4, 6]);
  });

  it("refuses a subtype that the level cannot copy and a weapon that the pedestrian does not carry", () => {
    const noSource = run(withPedestrian(), [{ type: EVENT_WEAPON_GIVE, subtype: 7 }]).state;
    const notCarried = run(withPedestrian(), [{ type: EVENT_WEAPON_REMOVE, index: 9 }]).state;

    assert.equal(noSource.notice, "Cannot give a weapon to pedestrian 0: the level has no carried weapon of subtype 7 to copy");
    assert.equal(notCarried.notice, "Cannot remove a weapon of pedestrian 0: it does not carry weapon 9");
    assert.deepEqual([undoSteps(noSource), undoSteps(notCarried)], [0, 0]);
  });

  it("move with the pedestrian when a drag moves it to a different tile", () => {
    const moved = run(start(), [action("tool", { tool: "entities" }), press(ON_PEDESTRIAN), move([95 + 32, 78 + 16]), RELEASE]).state;
    const level = moved.history.present.level;
    const readPlace = (offset) => [4, 6, 8].map((field) => level[offset + field] | (level[offset + field + 1] << 8));

    assert.deepEqual(readPlace(32776), [640, 896, 128]);
    assert.deepEqual([readPlace(71160), readPlace(71232)], [[640, 896, 128], [640, 896, 128]]);
    assert.equal(undoSteps(moved), 1);
  });
});

describe("the target of an objective", () => {
  const targetOf = (state) => view(state).panels.objectives[0].target;

  it("becomes the selected entity of the same kind, in one undo step, and the delete lock follows it", () => {
    const selected = run(start(), [select(VEHICLE_1)]).state;

    const retargeted = run(selected, [{ type: EVENT_OBJECTIVE_TARGET, index: 0 }]).state;

    assert.equal(view(selected).entityActions.deleteReason, null);
    assert.deepEqual(targetOf(retargeted), VEHICLE_1);
    assert.equal(view(retargeted).entityActions.deleteReason, "objective 0 points to it");
    assert.equal(view(run(retargeted, [select(VEHICLE_0)]).state).entityActions.deleteReason, null);
    assert.equal(undoSteps(retargeted), 1);
    assert.deepEqual(targetOf(run(retargeted, [UNDO]).state), VEHICLE_0);
  });

  it("stays when the selected entity is of a different kind: the notice gives the reason", () => {
    const refused = run(withPedestrian(), [{ type: EVENT_OBJECTIVE_TARGET, index: 0 }]).state;

    assert.deepEqual(targetOf(refused), VEHICLE_0);
    assert.equal(refused.notice, "Cannot make objective 0 name pedestrian 0: the target of the objective is a vehicle");
    assert.equal(undoSteps(refused), 0);
  });

  it("has a ring in the overlay, which moves to the new target", () => {
    const retargeted = run(start(), [select(VEHICLE_1), { type: EVENT_OBJECTIVE_TARGET, index: 0 }]).state;

    assert.deepEqual(view(start()).overlay.rings.map(({ position }) => position), [{ tileI: 384, tileJ: 384, tileK: 128 }]);
    assert.deepEqual(view(retargeted).overlay.rings.map(({ position }) => position), [{ tileI: 640, tileJ: 640, tileK: 128 }]);
  });
});

describe("the scripts on the map", () => {
  it("shows no script with no selection, the script of the selected pedestrian, and each script on request", () => {
    const all = run(start(), [{ type: EVENT_SCRIPTS_SHOWN, isShown: true }]).state;

    assert.equal(view(start()).overlay.markers.length, 0);
    assert.equal(view(withPedestrian()).overlay.markers.length, 2);
    assert.equal(view(all).overlay.markers.length, 2);
    assert.equal(view(run(all, [{ type: EVENT_SCRIPTS_SHOWN, isShown: false }]).state).overlay.markers.length, 0);
  });

  it("hides the markers and the rings above the level slice, and the pointer does not find a hidden marker", () => {
    const all = run(start(), [{ type: EVENT_SCRIPTS_SHOWN, isShown: true }, action("tool", { tool: "entities" })]).state;
    const sliced = run(all, [action("level-down"), { type: EVENT_HOVER, point: at(ON_WALK_MARKER) }]).state;

    assert.deepEqual([view(all).overlay.markers.length, view(all).overlay.rings.length], [2, 1]);
    assert.deepEqual([view(sliced).overlay.markers.length, view(sliced).overlay.rings.length], [0, 0]);
    assert.equal(view(sliced).hoverInfo, "");
  });

  it("shows the step under the pointer in the status bar, with the Entities tool", () => {
    const hovering = run(withPedestrian(), [{ type: EVENT_HOVER, point: at(ON_WALK_MARKER) }]).state;

    assert.equal(
      view(hovering).hoverInfo,
      "Script of pedestrian 0, step 1 | entry 1 | type 1, walk to point (deduced) | x 4, z 2, level 1 | drag to move it"
    );
  });
});

describe("a drag of a walk point", () => {
  const stepOf = (state) => view(state).panels.script.steps[0].text;
  const dragTo = (pixel) => [press(ON_WALK_MARKER), move(pixel), RELEASE];

  it("moves the step to the half tile under the pointer, in one undo step, and keeps the selection", () => {
    const dragged = run(withPedestrian(), dragTo([224, 72])).state;

    assert.equal(stepOf(dragged), "1. entry 1: type 1, walk to point (deduced), x 6, z 2, level 1");
    assert.deepEqual(dragged.selection, PEDESTRIAN);
    assert.equal(undoSteps(dragged), 1);
    assert.equal(stepOf(run(dragged, [UNDO]).state), "1. entry 1: type 1, walk to point (deduced), x 4, z 2, level 1");
  });

  it("changes only the two position bytes of the step in the level", () => {
    const before = withPedestrian().history.present.level;
    const after = run(withPedestrian(), dragTo([224, 72])).state.history.present.level;

    assert.deepEqual(before.keys().filter((position) => before[position] !== after[position]).toArray(), [97140]);
    assert.equal(after[97140], 6);
  });

  it("shows the moved marker during the drag, before the release", () => {
    const dragging = run(withPedestrian(), [press(ON_WALK_MARKER), move([224, 72])]).state;

    assert.deepEqual(view(dragging).overlay.markers[0].position, { tileI: 832, tileJ: 320, tileK: 128 });
    assert.equal(undoSteps(dragging), 0);
  });

  it("refuses a position outside the map: the notice gives the reason and the step stays", () => {
    const dragging = run(withPedestrian(), [press(ON_WALK_MARKER), move([256, 88])]).state;
    const released = run(dragging, [RELEASE]).state;

    assert.equal(dragging.notice, "Cannot move it there: the position is outside the map");
    assert.equal(stepOf(released), "1. entry 1: type 1, walk to point (deduced), x 4, z 2, level 1");
    assert.equal(undoSteps(released), 0);
  });

  it("does not start on a step that is not a walk step: the notice gives the reason", () => {
    const pressed = run(withPedestrian(), [press(ON_OTHER_MARKER)]).state;

    assert.equal(pressed.gesture, null);
    assert.equal(pressed.notice, "Cannot move step 2: only a walk step (type 1) can move");
    assert.deepEqual(pressed.selection, PEDESTRIAN);
  });

  it("needs a marker that is drawn: with no selection the press goes to the entities", () => {
    const pressed = run(start(), [action("tool", { tool: "entities" }), press(ON_WALK_MARKER), RELEASE]).state;

    assert.equal(undoSteps(pressed), 0);
    assert.equal(pressed.selection, null);
  });
});

describe("the panels of a scene", () => {
  it("are null for a map with no level, which also has no overlay", () => {
    const scene = { ...buildScene(), level: null, levelName: null };
    const shown = view(run(createEditorState(1), [{ type: EVENT_SCENE, scene }]).state);

    assert.equal(shown.panels, null);
    assert.deepEqual(shown.overlay, { lines: [], markers: [], rings: [] });
  });

  it("follow the selection", () => {
    assert.equal(view(start()).panels.entity, null);
    assert.equal(view(withPedestrian()).panels.entity.title, "Pedestrian 0");
    assert.equal(view(run(start(), [action("tool", { tool: "entities" }), press(ON_VEHICLE_1), RELEASE]).state).panels.entity.title, "Vehicle 1");
  });
});
