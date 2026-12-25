import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { buildEmptyLevel, objectAt, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import {
  EVENT_ACTION,
  EVENT_HELP_CLOSE,
  EVENT_HELP_TOGGLE,
  EVENT_HOVER,
  EVENT_KIND_SHOWN,
  EVENT_POINTER_DOWN,
  EVENT_POINTER_MOVE,
  EVENT_POINTER_UP,
  EVENT_SAVED,
  EVENT_SCENE,
  EVENT_SELECT_TILE,
  createEditorState,
  gestureForPress,
  updateEditor,
} from "./editor-state.js";
import { describeEditor } from "./editor-view.js";
import { canRedo, canUndo, isDirty } from "./history.js";

const TILE_PIXELS = 64 * 48;
const EMPTY = 0;
const SOLID = 1;
const OTHER = 2;
const OPAQUE_PIXEL = { transparent: false };
const TILE_TYPES = null;

// Tile 0 is transparent, the tiles 1 and 2 are fully opaque
const CONTEXT = {
  tileOpacity: [new Uint8Array(TILE_PIXELS), new Uint8Array(TILE_PIXELS).fill(1), new Uint8Array(TILE_PIXELS).fill(1)],
  eraseTile: 0,
};

/*
  A map of 4 x 4 columns and 2 levels (base x 128). Image rectangles, x right and y down:
  "back"  column (0, 0), level 0: x 128..191, y 0..47       level 1: y -16..31
  "front" column (1, 1), level 0: x 128..191, y 32..79
  The pixel (134, 40) is on both level 0 images, and the front one hides the back one. (134, 10) is only on the back.
*/
const buildMap = () => {
  const columns = Array.from({ length: 16 }, () => [EMPTY, EMPTY]);
  columns[0] = [SOLID, EMPTY];
  columns[5] = [SOLID, EMPTY];

  return new TileMap(4, 2, 4, columns);
};

const FRAMES = new Map([[7, { width: 4, height: 3, originX: -2, originY: -3, pixels: new Array(12).fill(OPAQUE_PIXEL) }]]);

/*
  A level for the map: vehicle 0 on tile (1, 1), object 0 on tile (3, 1) and pedestrian 0 on tile (1, 3), each at
  the centre of its tile, at altitude 128, with frame 7 (4 x 3 pixels, origin -2, -3).
  The frame of the vehicle is at x 158..161, y 45..47.
*/
const VEHICLE = { kind: "vehicle", index: 0 };
const ON_VEHICLE = [159, 46];

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 1, 1, [vehicleAt(0)], [2]);
  placeList(bytes, 3, 1, [objectAt(0)], [5]);
  placeList(bytes, 1, 3, [pedestrianAt(0)], [1]);
  [vehicleAt(0), objectAt(0), pedestrianAt(0)].forEach((offset) => writeUint16(bytes, offset + 16, 7));

  return bytes;
};

const buildScene = (level = buildLevel()) => ({
  mapName: "MAP01.DAT",
  levelName: level === null ? null : "GAME01.DAT",
  map: buildMap(),
  level,
  composedFrames: FRAMES,
  animation: null,
});

// The world point of a pixel: the world y points up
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
const press = (pixel, fields = {}) => ({ type: EVENT_POINTER_DOWN, point: at(pixel), button: 0, isSpaceDown: false, ...fields });
const move = (pixel) => ({ type: EVENT_POINTER_MOVE, point: at(pixel) });
const RELEASE = { type: EVENT_POINTER_UP };
const click = (pixel) => [press(pixel), RELEASE];
const useTool = (tool) => action("tool", { tool });

const start = (scene = buildScene()) => run(createEditorState(SOLID), [{ type: EVENT_SCENE, scene }]).state;
const tileAt = (state, x, y, z) => state.history.present.map.tilesData[x + z * 4][y];
const view = (state) => describeEditor(state, CONTEXT, TILE_TYPES);
const positionOf = (state, ref) => {
  const entity = view(state).entities.find((candidate) => candidate.kind === ref.kind && candidate.index === ref.index);

  return entity === undefined ? null : [entity.tileI, entity.tileJ, entity.tileK];
};

describe("the editor state at the start", () => {
  it("has no scene, the inspect tool and nothing to undo, save or show", () => {
    const shown = view(createEditorState(5));

    assert.equal(shown.tool, "inspect");
    assert.equal(shown.selectedTile, 5);
    assert.equal(shown.map, null);
    assert.deepEqual(shown.history, { canUndo: false, canRedo: false, canSave: false, isDirty: false, saveNote: "" });
    assert.deepEqual(shown.entityActions, {
      cloneReason: "select an entity with the Entities tool first",
      deleteReason: "select an entity with the Entities tool first",
      cloneNote: null,
    });
  });

  it("ignores the pointer and the edit keys before a scene is loaded", () => {
    const state = createEditorState(5);
    const events = [useTool("paint"), ...click([134, 40]), action("undo"), action("entity-delete"), action("level-down"), action("save")];
    const result = run(state, events);

    assert.equal(result.state.history, null);
    assert.deepEqual(result.effects, []);
  });
});

describe("tile gestures", () => {
  it("paint replaces the tile under the pointer, and the change is drawn before the release", () => {
    const pressed = run(start(), [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), press([134, 10])]).state;

    assert.equal(view(pressed).map.tilesData[0][0], OTHER);
    assert.equal(canUndo(pressed.history), false);
    assert.equal(tileAt(run(pressed, [RELEASE]).state, 0, 0, 0), OTHER);
  });

  it("a paint drag over two tiles is one undo step", () => {
    const events = [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), press([134, 10]), move([134, 60]), RELEASE];
    const painted = run(start(), events).state;
    const undone = run(painted, [action("undo")]).state;

    assert.deepEqual([tileAt(painted, 0, 0, 0), tileAt(painted, 1, 0, 1)], [OTHER, OTHER]);
    assert.equal(painted.history.past.length, 1);
    assert.deepEqual([tileAt(undone, 0, 0, 0), tileAt(undone, 1, 0, 1)], [SOLID, SOLID]);
    assert.equal(canUndo(undone.history), false);
  });

  it("a fast drag also paints the tiles between two pointer positions", () => {
    // From the back tile to a place below the map: the front tile is only between the two positions
    const events = [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), press([134, 10]), move([134, 200]), RELEASE];
    const painted = run(start(), events).state;

    assert.deepEqual([tileAt(painted, 0, 0, 0), tileAt(painted, 1, 0, 1)], [OTHER, OTHER]);
  });

  it("a drag goes from the last pointer position, not from the first one", () => {
    // Back tile, then far to the right, then below the map: the line from the first position would cross the front tile
    const events = [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), press([134, 10]), move([400, 10]), move([134, 200]), RELEASE];
    const painted = run(start(), events).state;

    assert.deepEqual([tileAt(painted, 0, 0, 0), tileAt(painted, 1, 0, 1)], [OTHER, SOLID]);
  });

  it("the keys of undo and redo do nothing during a gesture", () => {
    const edited = run(start(), [useTool("erase"), ...click([134, 40])]).state;
    const pressed = run(edited, [press([134, 40]), action("undo"), action("redo")]).state;

    assert.equal(pressed.history, edited.history);
    assert.equal(run(pressed, [RELEASE]).state.history.past.length, 2);
  });

  it("the page shows the tile that the gesture picks on, not the tile behind an erased tile", () => {
    const pressed = run(start(), [useTool("erase"), { type: EVENT_HOVER, point: at([134, 40]) }, press([134, 40])]).state;

    assert.equal(view(pressed).map.tilesData[5][0], EMPTY);
    assert.equal(view(pressed).hoverInfo, "Tile x 1, z 1, level 0 | tile 1");
    assert.equal(view(run(pressed, [RELEASE]).state).hoverInfo, "Tile x 0, z 0, level 0 | tile 1");
  });

  it("a drag picks on the map as it was at its start: erase does not dig to the tile behind", () => {
    const events = [useTool("erase"), press([134, 40]), move([135, 40]), move([134, 41]), RELEASE];
    const erased = run(start(), events).state;

    assert.deepEqual([tileAt(erased, 1, 0, 1), tileAt(erased, 0, 0, 0)], [EMPTY, SOLID]);
  });

  it("a second gesture picks on the changed map", () => {
    const events = [useTool("erase"), ...click([134, 40]), ...click([134, 40])];
    const erased = run(start(), events).state;

    assert.deepEqual([tileAt(erased, 1, 0, 1), tileAt(erased, 0, 0, 0)], [EMPTY, EMPTY]);
    assert.equal(erased.history.past.length, 2);
  });

  it("a gesture that changes nothing is no undo step", () => {
    const state = run(start(), [useTool("paint"), ...click([134, 10]), ...click([300, 300])]).state;

    assert.equal(canUndo(state.history), false);
    assert.equal(isDirty(state.history), false);
  });

  it("stack puts the tile one level up only at the press, and raises the level slice to show it", () => {
    const sliced = run(start(), [action("level-down"), { type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("stack")]).state;
    const stacked = run(sliced, [press([134, 10]), move([134, 12]), move([134, 60]), RELEASE]).state;

    assert.equal(sliced.display.maxLevel, 0);
    assert.deepEqual(stacked.history.present.map.tilesData[0], [SOLID, OTHER]);
    assert.deepEqual(stacked.history.present.map.tilesData[5], [SOLID, EMPTY]);
    assert.equal(stacked.display.maxLevel, 1);
  });

  it("the eyedropper selects the number of the picked tile and makes no undo step", () => {
    const painted = run(start(), [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), ...click([134, 60])]).state;
    const picked = run(painted, [{ type: EVENT_SELECT_TILE, tileNumber: SOLID }, useTool("eyedropper"), ...click([134, 60])]).state;

    assert.equal(picked.selectedTile, OTHER);
    assert.equal(picked.history.past.length, 1);
    assert.equal(run(picked, click([300, 300])).state.selectedTile, OTHER);
  });

  it("does not pick a tile above the level slice", () => {
    const columns = buildMap().tilesData.with(0, [SOLID, SOLID]);
    const scene = { ...buildScene(), map: new TileMap(4, 2, 4, columns) };
    const events = [action("level-down"), useTool("erase"), ...click([134, 10])];
    const erased = run(start(scene), events).state;

    assert.deepEqual(erased.history.present.map.tilesData[0], [EMPTY, SOLID]);
  });
});

describe("pan gestures", () => {
  it("never edit: the middle and right buttons and the space key with an edit tool, and each press with inspect", () => {
    const withPaint = run(start(), [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint")]).state;
    const pans = [
      [withPaint, { button: 1 }],
      [withPaint, { button: 2 }],
      [withPaint, { isSpaceDown: true }],
      [run(withPaint, [useTool("inspect")]).state, {}],
    ];

    pans.forEach(([state, fields]) => {
      const result = run(state, [press([134, 10], fields), move([134, 60]), RELEASE]);

      assert.equal(result.state.gesture, null, JSON.stringify(fields));
      assert.equal(result.state.history, state.history, JSON.stringify(fields));
    });
  });

  it("tells the controls what a press starts", () => {
    const withPaint = run(start(), [useTool("paint")]).state;

    assert.equal(gestureForPress(withPaint, { button: 0, isSpaceDown: false }), "edit");
    assert.equal(gestureForPress(withPaint, { button: 0, isSpaceDown: true }), "pan");
    assert.equal(gestureForPress(withPaint, { button: 2, isSpaceDown: false }), "pan");
    assert.equal(gestureForPress(start(), { button: 0, isSpaceDown: false }), "pan");
    assert.equal(gestureForPress(run(start(), [useTool("entities")]).state, { button: 0, isSpaceDown: false }), "edit");
  });
});

describe("entity gestures", () => {
  const withEntities = () => run(start(), [useTool("entities")]).state;

  it("a press selects the entity under the pointer, and a press on nothing clears the selection", () => {
    const selected = run(withEntities(), click(ON_VEHICLE)).state;

    assert.deepEqual(selected.selection, VEHICLE);
    assert.equal(canUndo(selected.history), false);
    assert.equal(run(selected, click([10, 10])).state.selection, null);
  });

  it("a drag moves the entity at its altitude, shows the move before the release and is one undo step", () => {
    // 32 pixels right and 16 down is one tile along tileI
    const dragging = run(withEntities(), [press(ON_VEHICLE), move([175, 54]), move([191, 62])]).state;
    const released = run(dragging, [RELEASE]).state;

    assert.deepEqual(positionOf(dragging, VEHICLE), [640, 384, 128]);
    assert.equal(canUndo(dragging.history), false);
    assert.deepEqual(positionOf(released, VEHICLE), [640, 384, 128]);
    assert.equal(released.history.past.length, 1);
    assert.deepEqual(released.selection, VEHICLE);
    assert.deepEqual(positionOf(run(released, [action("undo")]).state, VEHICLE), [384, 384, 128]);
  });

  it("a press on nothing and a drag after it change nothing", () => {
    const state = withEntities();
    const dragged = run(state, [press([10, 10]), move([60, 60]), RELEASE]).state;

    assert.equal(dragged.history, state.history);
    assert.deepEqual([dragged.gesture, dragged.selection, dragged.notice], [null, null, ""]);
  });

  it("a drag back to the start is no undo step", () => {
    const state = run(withEntities(), [press(ON_VEHICLE), move([191, 62]), move(ON_VEHICLE), RELEASE]).state;

    assert.equal(canUndo(state.history), false);
    assert.equal(isDirty(state.history), false);
  });

  it("a drag outside the map keeps the last accepted position and shows the reason", () => {
    const state = run(withEntities(), [press(ON_VEHICLE), move([191, 62]), move([2000, 46])]).state;

    assert.deepEqual(positionOf(state, VEHICLE), [640, 384, 128]);
    assert.equal(state.notice, "Cannot move it there: the position is outside the map");
    assert.equal(run(state, [move([191, 62])]).state.notice, "");
  });

  it("a refused move leaves no undo step and no unsaved change", () => {
    const level = buildLevel();
    writeUint16(level, vehicleAt(0) + 28, 2);
    const state = run(start(buildScene(level)), [useTool("entities"), press(ON_VEHICLE), move([191, 62]), RELEASE]).state;

    assert.equal(state.notice, "Cannot move it there: it carries pedestrian 0, and their seat links are broken");
    assert.deepEqual(positionOf(state, VEHICLE), [384, 384, 128]);
    assert.equal(canUndo(state.history), false);
    assert.equal(isDirty(state.history), false);
    assert.deepEqual(state.selection, VEHICLE);
  });

  it("does nothing in a scene with no level", () => {
    const state = run(start(buildScene(null)), [useTool("entities"), ...click(ON_VEHICLE), action("entity-clone"), action("entity-delete")]).state;

    assert.equal(state.selection, null);
    assert.equal(canUndo(state.history), false);
  });
});

describe("entity keys", () => {
  const withVehicle = () => run(start(), [useTool("entities"), ...click(ON_VEHICLE)]).state;

  it("nudge and raise move the selected entity, one undo step for each key", () => {
    const events = [action("entity-nudge", { tileI: 32, tileJ: 0 }), action("entity-nudge", { tileI: 0, tileJ: 256 }), action("entity-raise", { tileK: -128 })];
    const state = run(withVehicle(), events).state;

    assert.deepEqual(positionOf(state, VEHICLE), [416, 640, 0]);
    assert.equal(state.history.past.length, 3);
  });

  it("a refused key edit changes nothing and shows the reason, and the next accepted edit clears it", () => {
    // The map has 2 levels, so the altitude 256 is its top and the last valid altitude
    const atTop = run(withVehicle(), [action("entity-raise", { tileK: 128 })]).state;
    const refused = run(atTop, [action("entity-raise", { tileK: 128 })]).state;

    assert.deepEqual(positionOf(atTop, VEHICLE), [384, 384, 256]);
    assert.equal(atTop.notice, "");
    assert.equal(refused.notice, "Cannot move vehicle 0: the position is outside the map");
    assert.deepEqual(positionOf(refused, VEHICLE), [384, 384, 256]);
    assert.equal(refused.history, atTop.history);
    assert.equal(run(refused, [action("entity-raise", { tileK: -128 })]).state.notice, "");
  });

  it("delete removes the selected entity and the selection, and undo brings the entity back without the selection", () => {
    const deleted = run(withVehicle(), [action("entity-delete")]).state;
    const undone = run(deleted, [action("undo")]).state;

    assert.equal(positionOf(deleted, VEHICLE), null);
    assert.equal(deleted.selection, null);
    assert.deepEqual(positionOf(undone, VEHICLE), [384, 384, 128]);
    assert.equal(undone.selection, null);
  });

  it("a refused delete names the reason", () => {
    const level = buildLevel();
    writeUint16(level, 97128 + 2, vehicleAt(0) - 32774);
    const state = run(start(buildScene(level)), [useTool("entities"), ...click(ON_VEHICLE), action("entity-delete")]).state;

    assert.equal(state.notice, "Cannot delete vehicle 0: scenario 0 points to it");
    assert.deepEqual(positionOf(state, VEHICLE), [384, 384, 128]);
  });

  it("the keys do nothing during a gesture and with no selection", () => {
    const dragging = run(withVehicle(), [press(ON_VEHICLE), action("entity-delete"), action("entity-nudge", { tileI: 32, tileJ: 0 }), action("undo")]).state;
    const unselected = run(start(), [action("entity-delete"), action("entity-clone"), action("entity-nudge", { tileI: 32, tileJ: 0 })]).state;

    assert.deepEqual(positionOf(dragging, VEHICLE), [384, 384, 128]);
    assert.notEqual(dragging.gesture, null);
    assert.equal(canUndo(dragging.history), false);
    assert.equal(canUndo(unselected.history), false);
  });
});

describe("clone", () => {
  it("selects the copy, which a drag moves at once: two undo steps", () => {
    const initial = start();
    const cloned = run(initial, [useTool("entities"), ...click(ON_VEHICLE), action("entity-clone")]).state;
    const copy = { kind: "vehicle", index: 1 };
    // The copy is one tile along tileI: 32 pixels right and 16 down. Drag it one tile along tileJ: 32 left, 16 down.
    const dragged = run(cloned, [press([191, 62]), move([159, 78]), RELEASE]).state;

    assert.deepEqual(cloned.selection, copy);
    assert.deepEqual(positionOf(cloned, copy), [640, 384, 128]);
    assert.deepEqual(positionOf(dragged, copy), [640, 640, 128]);
    assert.deepEqual(positionOf(dragged, VEHICLE), [384, 384, 128]);
    assert.equal(dragged.history.past.length, 2);
    assert.equal(run(dragged, [action("undo"), action("undo")]).state.history.present, initial.history.present);
  });

  it("undo of a clone removes the copy and the selection", () => {
    const cloned = run(start(), [useTool("entities"), ...click(ON_VEHICLE), action("entity-clone")]).state;
    const undone = run(cloned, [action("undo")]).state;

    assert.equal(positionOf(undone, { kind: "vehicle", index: 1 }), null);
    assert.equal(undone.selection, null);
    assert.equal(isDirty(undone.history), false);
  });

  it("a refused clone names the reason and makes no undo step", () => {
    const level = buildLevel();
    writeUint16(level, vehicleAt(0) + 28, 2);
    const state = run(start(buildScene(level)), [useTool("entities"), ...click(ON_VEHICLE), action("entity-clone")]).state;

    assert.equal(state.notice, "Cannot clone vehicle 0: it carries pedestrian 0");
    assert.equal(canUndo(state.history), false);
    assert.deepEqual(state.selection, VEHICLE);
  });
});

describe("the Escape key and the help", () => {
  it("closes the help first and keeps the selection, then clears the selection", () => {
    const state = run(start(), [useTool("entities"), ...click(ON_VEHICLE), { type: EVENT_HELP_TOGGLE }]).state;
    const once = run(state, [action("selection-clear")]).state;
    const twice = run(once, [action("selection-clear")]).state;

    assert.equal(state.isHelpOpen, true);
    assert.deepEqual([once.isHelpOpen, once.selection], [false, VEHICLE]);
    assert.deepEqual([twice.isHelpOpen, twice.selection], [false, null]);
  });

  it("the help button opens and closes the help, and the close button closes it", () => {
    const opened = run(start(), [{ type: EVENT_HELP_TOGGLE }]).state;

    assert.equal(view(opened).isHelpOpen, true);
    assert.equal(run(opened, [{ type: EVENT_HELP_TOGGLE }]).state.isHelpOpen, false);
    assert.equal(run(opened, [{ type: EVENT_HELP_CLOSE }]).state.isHelpOpen, false);
    assert.equal(run(start(), [{ type: EVENT_HELP_CLOSE }]).state.isHelpOpen, false);
  });
});

describe("hidden entities", () => {
  const withVehicle = () => run(start(), [useTool("entities"), ...click(ON_VEHICLE)]).state;

  it("the selection is cleared when its kind is hidden, and a hidden entity cannot be selected", () => {
    const hidden = run(withVehicle(), [{ type: EVENT_KIND_SHOWN, kind: "vehicle", isShown: false }]).state;

    assert.equal(hidden.selection, null);
    assert.equal(run(hidden, click(ON_VEHICLE)).state.selection, null);
    assert.deepEqual(run(hidden, [{ type: EVENT_KIND_SHOWN, kind: "vehicle", isShown: true }, ...click(ON_VEHICLE)]).state.selection, VEHICLE);
  });

  it("the selection stays when a different kind is hidden", () => {
    const state = run(withVehicle(), [{ type: EVENT_KIND_SHOWN, kind: "object", isShown: false }]).state;

    assert.deepEqual(state.selection, VEHICLE);
    assert.deepEqual(view(state).entities.length, 3);
  });

  it("the selection is cleared when the level slice goes below the entity (altitude 128 is level 1)", () => {
    const sliced = run(withVehicle(), [action("level-down")]).state;

    assert.equal(sliced.display.maxLevel, 0);
    assert.equal(sliced.selection, null);
    assert.equal(run(sliced, click(ON_VEHICLE)).state.selection, null);
  });

  it("the level slice stays between level 0 and the highest level of the map", () => {
    const state = start();

    assert.equal(state.display.maxLevel, 1);
    assert.equal(run(state, [action("level-up")]).state.display.maxLevel, 1);
    assert.equal(run(state, [action("level-down"), action("level-down")]).state.display.maxLevel, 0);
  });
});

describe("save", () => {
  const saveEffects = (state) => run(state, [action("save")]).effects;
  const describePlan = ([effect]) => [effect.type, effect.plan, effect.names];

  it("asks to write a copy of the map and of the level when nothing has changes", () => {
    const state = start();
    const [effect] = saveEffects(state);

    assert.deepEqual(describePlan([effect]), ["save", { map: true, level: true }, { mapName: "MAP01.DAT", levelName: "GAME01.DAT" }]);
    assert.equal(effect.state, state.history.present);
    assert.equal(effect.scene, state.scene);
  });

  it("asks to write only the map after a tile edit, only the level after an entity edit, and both after both", () => {
    const paint = [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), ...click([134, 10])];
    const nudge = [useTool("entities"), ...click(ON_VEHICLE), action("entity-nudge", { tileI: 32, tileJ: 0 })];

    assert.deepEqual(describePlan(saveEffects(run(start(), paint).state)), ["save", { map: true, level: false }, { mapName: "MAP01.DAT", levelName: null }]);
    assert.deepEqual(describePlan(saveEffects(run(start(), nudge).state)), ["save", { map: false, level: true }, { mapName: null, levelName: "GAME01.DAT" }]);
    assert.deepEqual(describePlan(saveEffects(run(start(), [...paint, ...nudge]).state)), ["save", { map: true, level: true }, { mapName: "MAP01.DAT", levelName: "GAME01.DAT" }]);
  });

  it("asks to write only the map in a scene with no level", () => {
    assert.deepEqual(describePlan(saveEffects(start(buildScene(null)))), ["save", { map: true, level: false }, { mapName: "MAP01.DAT", levelName: null }]);
  });

  it("marks the written state as saved, shows which files were written and tells the page", () => {
    const edited = run(start(), [useTool("erase"), ...click([134, 40])]).state;
    const [effect] = saveEffects(edited);
    const saved = run(edited, [{ type: EVENT_SAVED, scene: effect.scene, state: effect.state, names: effect.names }]);

    assert.equal(isDirty(edited.history), true);
    assert.equal(isDirty(saved.state.history), false);
    assert.deepEqual(view(saved.state).history, {
      canUndo: true,
      canRedo: false,
      canSave: true,
      isDirty: false,
      saveNote: "Saved MAP01.DAT to output/edited",
    });
    assert.deepEqual(saved.effects, [{ type: "saved", names: { mapName: "MAP01.DAT", levelName: null } }]);
  });

  it("stays dirty when an edit was made while the files were written", () => {
    const edited = run(start(), [useTool("erase"), ...click([134, 40])]).state;
    const [effect] = saveEffects(edited);
    const later = run(edited, [...click([134, 40]), { type: EVENT_SAVED, scene: effect.scene, state: effect.state, names: effect.names }]).state;

    assert.equal(isDirty(later.history), true);
    assert.equal(isDirty(run(later, [action("undo")]).state.history), false);
  });

  it("ignores the end of a save of a scene that is not loaded any more", () => {
    const edited = run(start(), [useTool("erase"), ...click([134, 40])]).state;
    const [effect] = saveEffects(edited);
    const other = run(edited, [{ type: EVENT_SCENE, scene: buildScene() }]).state;
    const result = run(other, [{ type: EVENT_SAVED, scene: effect.scene, state: effect.state, names: effect.names }]);

    assert.equal(result.state, other);
    assert.deepEqual(result.effects, []);
  });

  it("clears the save note at the next edit or undo", () => {
    const state = start();
    const [effect] = saveEffects(state);
    const saved = run(state, [{ type: EVENT_SAVED, scene: effect.scene, state: effect.state, names: effect.names }]).state;

    assert.equal(saved.saveNote, "Saved MAP01.DAT and GAME01.DAT to output/edited");
    assert.equal(run(saved, [useTool("erase"), ...click([134, 40])]).state.saveNote, "");
  });
});

describe("unsaved changes across tile and entity edits", () => {
  it("one history holds both kinds of edit in order, and the state is clean again after the undo of each one", () => {
    const paint = [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), ...click([134, 10])];
    const nudge = [useTool("entities"), ...click(ON_VEHICLE), action("entity-nudge", { tileI: 32, tileJ: 0 })];
    const edited = run(start(), [...paint, ...nudge]).state;
    const oneUndo = run(edited, [action("undo")]).state;
    const twoUndos = run(oneUndo, [action("undo")]).state;

    assert.deepEqual([tileAt(oneUndo, 0, 0, 0), positionOf(oneUndo, VEHICLE)], [OTHER, [384, 384, 128]]);
    assert.deepEqual([isDirty(edited.history), isDirty(oneUndo.history), isDirty(twoUndos.history)], [true, true, false]);
    assert.equal(tileAt(twoUndos, 0, 0, 0), SOLID);
    assert.deepEqual([canUndo(twoUndos.history), canRedo(twoUndos.history)], [false, true]);
    assert.deepEqual(positionOf(run(twoUndos, [action("redo"), action("redo")]).state, VEHICLE), [416, 384, 128]);
  });

  it("an entity edit keeps the map of the state, and a tile edit keeps the level bytes", () => {
    const state = start();
    const nudged = run(state, [useTool("entities"), ...click(ON_VEHICLE), action("entity-nudge", { tileI: 32, tileJ: 0 })]).state;
    const painted = run(state, [useTool("erase"), ...click([134, 40])]).state;

    assert.equal(nudged.history.present.map, state.history.present.map);
    assert.equal(painted.history.present.level, state.history.present.level);
  });
});

describe("a new scene", () => {
  it("starts a clean history with no selection, and keeps the tool and the selected tile", () => {
    const edited = run(start(), [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("entities"), ...click(ON_VEHICLE), action("entity-delete")]).state;
    const reloaded = run(edited, [{ type: EVENT_SCENE, scene: buildScene() }]).state;

    assert.deepEqual([canUndo(reloaded.history), isDirty(reloaded.history), reloaded.selection], [false, false, null]);
    assert.deepEqual([reloaded.tool, reloaded.selectedTile], ["entities", OTHER]);
  });

  it("clears the selection also when the new scene has an entity in the same slot", () => {
    const selected = run(start(), [useTool("entities"), ...click(ON_VEHICLE)]).state;

    assert.deepEqual(selected.selection, VEHICLE);
    assert.equal(run(selected, [{ type: EVENT_SCENE, scene: buildScene() }]).state.selection, null);
  });

  it("a new scene shows the notice that comes with it, and clears the notice of the scene before", () => {
    const noticed = run(start(), [{ type: EVENT_SCENE, scene: buildScene(), notice: "The palette stays HPAL02.DAT." }]).state;

    assert.equal(view(noticed).notice, "The palette stays HPAL02.DAT.");
    assert.equal(view(run(noticed, [{ type: EVENT_SCENE, scene: buildScene() }]).state).notice, "");
  });

  it("keeps the level slice for the same map file and shows each level for a different one", () => {
    const sliced = run(start(), [action("level-down")]).state;

    assert.equal(run(sliced, [{ type: EVENT_SCENE, scene: buildScene() }]).state.display.maxLevel, 0);
    assert.equal(run(sliced, [{ type: EVENT_SCENE, scene: { ...buildScene(), mapName: "MAP02.DAT" } }]).state.display.maxLevel, 1);
  });
});

describe("what the page shows", () => {
  it("the tile under the pointer, with the highlight of the tool", () => {
    const hovering = run(start(), [{ type: EVENT_HOVER, point: at([134, 10]) }]).state;
    const stacking = run(hovering, [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("stack")]).state;

    assert.equal(view(hovering).hoverInfo, "Tile x 0, z 0, level 0 | tile 1");
    assert.deepEqual(view(hovering).highlight, { x: 0, y: 0, z: 0, tileNumber: 1 });
    assert.deepEqual(view(stacking).highlight, { x: 0, y: 1, z: 0, tileNumber: 2 });
    assert.equal(view(run(hovering, [{ type: EVENT_HOVER, point: null }]).state).hoverInfo, "");
  });

  it("inspect shows the entity in front of a tile with what the editor can do with it, an edit tool shows the tile", () => {
    const onVehicle = run(start(), [{ type: EVENT_HOVER, point: at(ON_VEHICLE) }]).state;

    assert.equal(
      view(onVehicle).hoverInfo,
      "Vehicle slot 0 | tileI 384, tileJ 384, tileK 128 | frame 7 | subtype 0 | can move and be deleted"
    );
    assert.equal(view(onVehicle).highlight, null);
    assert.equal(view(run(onVehicle, [useTool("paint")]).state).hoverInfo, "Tile x 1, z 1, level 0 | tile 1");
    assert.equal(view(run(onVehicle, [useTool("entities")]).state).highlight, null);
  });

  it("the selected entity with its slot use, and the reasons for the Clone and Delete buttons", () => {
    const level = buildLevel();
    writeUint16(level, 97128 + 2, vehicleAt(0) - 32774);
    const state = run(start(buildScene(level)), [useTool("entities"), ...click(ON_VEHICLE)]).state;
    const shown = view(state);

    assert.equal(
      shown.selectionInfo,
      "Selected: Vehicle slot 0 | tileI 384, tileJ 384, tileK 128 | frame 7 | subtype 0 | delete locked: scenario 0 points to it | vehicles 1/64"
    );
    assert.deepEqual(shown.entityActions, { cloneReason: null, deleteReason: "scenario 0 points to it", cloneNote: null });
    assert.deepEqual([shown.selectedEntity.kind, shown.selectedEntity.index], ["vehicle", 0]);
  });

  it("the level slice, the tool and the label of the selected tile", () => {
    const shown = view(run(start(), [action("level-down"), useTool("erase"), { type: EVENT_SELECT_TILE, tileNumber: OTHER }]).state);

    assert.deepEqual([shown.levelSlice, shown.tool, shown.selectedTileLabel], ["Levels 0..0", "erase", "Tile 2"]);
    assert.equal(view(start()).levelSlice, "Levels 0..1 (all)");
  });

  it("undo, redo, save and the unsaved marker", () => {
    const edited = run(start(), [useTool("erase"), ...click([134, 40])]).state;

    assert.deepEqual(view(start()).history, { canUndo: false, canRedo: false, canSave: true, isDirty: false, saveNote: "" });
    assert.deepEqual(view(edited).history, { canUndo: true, canRedo: false, canSave: true, isDirty: true, saveNote: "" });
    assert.deepEqual(view(run(edited, [action("undo")]).state).history, { canUndo: false, canRedo: true, canSave: true, isDirty: false, saveNote: "" });
  });
});

describe("a gesture that is not released yet", () => {
  const paintedTiles = (state) => [tileAt(state, 0, 0, 0), tileAt(state, 1, 0, 1)];
  const painting = () => run(start(), [{ type: EVENT_SELECT_TILE, tileNumber: OTHER }, useTool("paint"), press([134, 10])]).state;
  const dragging = () => run(start(), [useTool("entities"), press(ON_VEHICLE)]).state;

  it("ignores a tool key, and the drag goes on with the tool of the gesture", () => {
    const pressed = run(painting(), [useTool("fill")]).state;
    const released = run(pressed, [move([134, 60]), RELEASE]).state;

    assert.equal(pressed.tool, "paint");
    assert.deepEqual(paintedTiles(released), [OTHER, OTHER]);
    assert.equal(run(released, [useTool("fill")]).state.tool, "fill");
  });

  it("shows the preview of the tool of the gesture, also when a different tool is active", () => {
    const hover = { type: EVENT_HOVER, point: at([134, 10]) };
    const states = [painting(), dragging()].map((state) => ({ ...run(state, [hover]).state, tool: "fill" }));

    assert.deepEqual(states.map((state) => view(state).highlights.length), [1, 0]);
  });

  it("ignores a second press, so that the change of the first press stays", () => {
    const released = run(painting(), [press([134, 60]), RELEASE]).state;

    assert.deepEqual(paintedTiles(released), [OTHER, SOLID]);
    assert.equal(released.history.past.length, 1);
  });

  it("stays an edit for each press, so that the release of the pointer always ends it", () => {
    assert.equal(gestureForPress(painting(), { button: 0, isSpaceDown: true }), "edit");
    assert.equal(gestureForPress(painting(), { button: 1, isSpaceDown: false }), "edit");
  });

  it("ignores a save, and a save after the release writes the change", () => {
    const during = run(painting(), [action("save")]);
    const after = run(painting(), [RELEASE, action("save")]);

    assert.deepEqual([during.effects.length, during.state.isReportOpen], [0, false]);
    assert.equal(after.effects[0].state.map.tilesData[0][0], OTHER);
  });

  it("ignores the keys of the level slice, so that the dragged entity stays selected", () => {
    const sliced = run(dragging(), [action("level-down"), action("level-up"), action("level-down")]).state;

    assert.equal(sliced.display.maxLevel, 1);
    assert.deepEqual(sliced.selection, VEHICLE);
  });
});

describe("the save note", () => {
  const saved = () => {
    const state = start();
    const [effect] = run(state, [action("save")]).effects;

    return run(state, [{ type: EVENT_SAVED, scene: effect.scene, state: effect.state, names: effect.names }]).state;
  };
  const NOTE = "Saved MAP01.DAT and GAME01.DAT to output/edited";

  it("stays after a click that only selects an entity, and after an undo with nothing to undo", () => {
    const selected = run(saved(), [useTool("entities"), ...click(ON_VEHICLE)]).state;

    assert.deepEqual(selected.selection, VEHICLE);
    assert.equal(selected.saveNote, NOTE);
    assert.equal(run(saved(), [action("undo")]).state.saveNote, NOTE);
  });

  it("goes away with a drag that moves the entity, and with its undo", () => {
    const moved = run(saved(), [useTool("entities"), press(ON_VEHICLE), move([191, 62]), RELEASE]).state;

    assert.equal(moved.history.past.length, 1);
    assert.equal(moved.saveNote, "");
    assert.equal(run({ ...moved, saveNote: NOTE }, [action("undo")]).state.saveNote, "");
  });
});
