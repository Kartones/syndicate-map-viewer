import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { addRuleAnimations, buildAnimation } from "../../test-support/animation.js";
import { buildEmptyLevel, objectAt, pedestrianAt, placeList, readUint16, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import {
  EVENT_ACTION,
  EVENT_ENTITY_SELECT,
  EVENT_FIELD,
  EVENT_HOVER,
  EVENT_POINTER_DOWN,
  EVENT_POINTER_MOVE,
  EVENT_POINTER_UP,
  EVENT_SCENE,
  EVENT_VIEW_OPTION,
  createEditorState,
  listVisibleEntities,
  updateEditor,
} from "./editor-state.js";
import { describeEditor } from "./editor-view.js";

const TILE_PIXELS = 64 * 48;
const CLEAR = new Uint8Array(TILE_PIXELS);

// Only the top face of the ground tile is opaque: a diamond of 64 x 32 pixels. So one point is on one tile of a level.
const OPAQUE = Uint8Array.from({ length: TILE_PIXELS }, (_, pixel) => {
  const [x, y] = [pixel % 64, Math.floor(pixel / 64)];

  return Math.abs(x + 0.5 - 32) / 32 + Math.abs(y + 0.5 - 16) / 16 <= 1 ? 1 : 0;
});
const OPAQUE_PIXEL = { transparent: false };
const FRAME = { width: 4, height: 3, originX: -2, originY: -3, pixels: new Array(12).fill(OPAQUE_PIXEL) };
const FRAMES = new Map([7, 2000, 2010, 2020, 2030, 3000, 3010].map((frame) => [frame, FRAME]));

// The tiles 0 to 4 are transparent, like in the tile set of the game. Tile 5 is the ground.
const CONTEXT = {
  tileOpacity: [CLEAR, CLEAR, CLEAR, CLEAR, CLEAR, OPAQUE],
  eraseTile: 0,
  openAirTile: 3,
  emptyTiles: new Set([0, 1, 2, 3, 4]),
  tileTypes: [0, 16, 5, 0, 0, 5],
};

const PEDESTRIAN = { kind: "pedestrian", index: 8 };
const INSIDE = { kind: "pedestrian", index: 9 };
const CAR = { kind: "vehicle", index: 0 };
const DOOR = { kind: "object", index: 0 };

/*
  A map of 6 x 6 columns and 3 levels: ground under open air (tile 3). The column (3, 3) has a tile 4 at level 1,
  the column (4, 4) has the ground at the levels 0 and 1, and the column (5, 4) has the ground at each level.
  The level has pedestrian 8 on the tile (2, 2), pedestrian 9 on the tile (3, 3), in the tile 4, a regular car
  (vehicle 0, animation 446, frame 2000) on the tile (2, 3), which points to larger rows, and a closed door
  (object 0, base animation 1077) on the tile (3, 2). Each one is at the altitude 128.
*/
const columnOf = (index) => {
  if (index === 3 + 3 * 6) {
    return [5, 4, 3];
  }

  if (index === 5 + 4 * 6) {
    return [5, 5, 5];
  }

  return index === 4 + 4 * 6 ? [5, 5, 3] : [5, 3, 3];
};

const buildMap = () => new TileMap(6, 3, 6, Array.from({ length: 36 }, (_, index) => columnOf(index)));

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 2, 2, [pedestrianAt(8)], [1]);
  placeList(bytes, 3, 3, [pedestrianAt(9)], [1]);
  placeList(bytes, 2, 3, [vehicleAt(0)], [2]);
  placeList(bytes, 3, 2, [objectAt(0)], [5]);
  [pedestrianAt(8), pedestrianAt(9)].forEach((offset) => {
    bytes[offset + 10] = 4;
    writeUint16(bytes, offset + 16, 7);
  });
  bytes[vehicleAt(0) + 25] = 13;
  writeUint16(bytes, vehicleAt(0) + 16, 2000);
  writeUint16(bytes, vehicleAt(0) + 18, 446);
  bytes[objectAt(0) + 25] = 12;
  [[14, 1077], [16, 3000], [18, 1077]].forEach(([field, value]) => writeUint16(bytes, objectAt(0) + field, value));

  return bytes;
};

const buildScene = () => ({
  mapName: "MAP01.DAT",
  levelName: "GAME01.DAT",
  map: buildMap(),
  level: buildLevel(),
  composedFrames: FRAMES,
  animation: addRuleAnimations(buildAnimation()),
});

const run = (state, events) => events.reduce((current, event) => updateEditor(current, event, CONTEXT).state, state);
const start = () => run(createEditorState(5), [{ type: EVENT_SCENE, scene: buildScene() }]);
const select = (ref) => ({ type: EVENT_ENTITY_SELECT, ref });
const action = (type, fields = {}) => ({ type: EVENT_ACTION, action: { type, ...fields } });
const turn = (value) => ({ type: EVENT_FIELD, field: "direction", value });
const setOption = (option, isOn) => ({ type: EVENT_VIEW_OPTION, option, isOn });
const view = (state) => describeEditor(state, CONTEXT, CONTEXT.tileTypes);
const levelOf = (state) => state.history.present.level;
const fieldOf = (state, offset, field) => readUint16(levelOf(state), offset + field);

// A point on the top of the tile (x, z) of a level, 4 pixels above its centre, as a world point: the picture of a
// tile is 64 x 48 pixels, and the centre of a top is also the corner of the top of a tile in front of it
const onTile = (x, z, level) => ({ x: (x - z) * 32 + 6 * 32 + 32, y: -((x + z) * 16 - level * 16 + 12) });
const press = (point, isShiftDown = false) => ({ type: EVENT_POINTER_DOWN, point, button: 0, isSpaceDown: false, isShiftDown });
const RELEASE = { type: EVENT_POINTER_UP };
const click = (point) => [press(point), RELEASE];
const tileAt = (state, x, z, level) => state.history.present.map.tilesData[x + z * 6][level];

describe("a turn of a vehicle through the editor", () => {
  it("writes the orientation, the animation of the game rule and its first frame, in one undo step", () => {
    const turned = run(start(), [select(CAR), turn(64)]);

    assert.deepEqual([26, 18, 16].map((field) => fieldOf(turned, vehicleAt(0), field)), [64, 448, 2010]);
    assert.equal(turned.history.past.length, 1);
    assert.equal(view(turned).panels.entity.direction, 64);
  });

  it("shows the new frame at once: the entity of the view has the frame of the new direction", () => {
    const shown = view(run(start(), [select(CAR), turn(192)]));

    assert.equal(shown.selectedEntity.currentFrame, 2030);
  });

  it("refuses a direction that is not one of the four, and the notice gives the reason", () => {
    const refused = run(start(), [select(CAR), turn(32)]);

    assert.equal(refused.notice, "Cannot change vehicle 0: the direction of a vehicle must be 0, 64, 128 or 192");
    assert.equal(refused.history.past.length, 0);
  });

  it("gives the original bytes after a turn and an undo, and after a turn and the turn back", () => {
    const state = start();
    const original = levelOf(state);
    const turned = run(state, [select(CAR), turn(128)]);

    assert.equal(levelOf(run(turned, [action("undo")])), original);
    assert.deepEqual(levelOf(run(turned, [turn(0)])), original);
  });
});

describe("a turn of an object through the editor", () => {
  it("writes the other picture of a door", () => {
    const turned = run(start(), [select(DOOR), turn(64)]);

    assert.deepEqual([26, 18, 16].map((field) => fieldOf(turned, objectAt(0), field)), [64, 1078, 3010]);
  });

  it("refuses a traffic light with the reason", () => {
    const scene = buildScene();
    scene.level[objectAt(0) + 25] = 6;
    const refused = run(run(createEditorState(5), [{ type: EVENT_SCENE, scene }]), [select(DOOR), turn(64)]);

    assert.equal(refused.notice, "Cannot change object 0: the direction byte of a traffic light is a timer, not a direction");
  });
});

describe("an entity that the game does not draw", () => {
  const REASON = "the game does not draw it: it is in a tile 4";

  it("is drawn and can be selected with the hidden option, which is on at the start", () => {
    const state = run(start(), [select(INSIDE)]);

    assert.deepEqual(state.selection, INSIDE);
    assert.equal(listVisibleEntities(state).length, 4);
  });

  it("has the reason in the selection bar and in the notes of the entity panel", () => {
    const shown = view(run(start(), [select(INSIDE)]));

    assert.match(shown.selectionInfo, /\| can move and be deleted \| the game does not draw it: it is in a tile 4 \| pedestrians 2\/256$/);
    assert.deepEqual(shown.panels.entity.notes, ["The game does not draw it: it is in a tile 4."]);
    assert.doesNotMatch(view(run(start(), [select(PEDESTRIAN)])).selectionInfo, /does not draw/);
  });

  it("has the reason in the hover text", () => {
    // Pedestrian 9 is at 896, 896, 128: its anchor is at the pixel 224, 112, and its frame is 3 pixels above it
    const hovered = run(start(), [action("tool", { tool: "entities" }), { type: EVENT_HOVER, point: { x: 223.5, y: -110.5 } }]);

    assert.equal(view(hovered).hoverInfo.endsWith(`| ${REASON}`), true, view(hovered).hoverInfo);
  });

  it("is hidden like in the game without the option: it leaves the selection and cannot be selected", () => {
    const hidden = run(start(), [select(INSIDE), setOption("hidden", false)]);
    const refused = run(hidden, [select(INSIDE)]);

    assert.equal(hidden.selection, null);
    assert.deepEqual(listVisibleEntities(hidden).map(({ index }) => index).sort(), [0, 0, 8]);
    assert.equal(refused.notice, "Cannot select pedestrian 9: it is not shown. Show its kind and its level first.");
  });

  it("follows the map: with the tile 3 in the place of its tile 4 the game draws it, and the reason goes away", () => {
    const erased = run(start(), [action("tool", { tool: "stack" }), { type: "select-tile", tileNumber: 3 }, ...click(onTile(3, 3, 0)), select(INSIDE)]);

    assert.equal(tileAt(erased, 3, 3, 1), 3);
    assert.doesNotMatch(view(erased).selectionInfo, /does not draw/);
    assert.equal(listVisibleEntities(run(erased, [setOption("hidden", false)])).length, 4);
  });

  it("has the flag reason for a driver, with 5 in byte 10", () => {
    const scene = buildScene();
    scene.level[pedestrianAt(8) + 10] = 5;
    const shown = view(run(run(createEditorState(5), [{ type: EVENT_SCENE, scene }]), [select(PEDESTRIAN)]));

    assert.match(shown.selectionInfo, /the game does not draw it: bit 1 of its flags \(byte 10\) is set/);
  });
});

describe("the Erase tool with the two tiles of the game", () => {
  const erase = (x, z, level) => run(start(), [action("tool", { tool: "erase" }), ...click(onTile(x, z, level))]);

  it("writes tile 3 in the open: the tile above the erased ground is open air", () => {
    assert.equal(tileAt(erase(4, 4, 1), 4, 4, 1), 3);
  });

  it("writes tile 0 at level 0", () => {
    assert.equal(tileAt(erase(1, 1, 0), 1, 1, 0), 0);
  });

  it("writes tile 0 under a tile that is not open air", () => {
    const state = run(start(), [action("tool", { tool: "erase" }), action("level-down"), action("level-down"), ...click(onTile(4, 4, 0))]);

    assert.deepEqual(state.history.present.map.tilesData[4 + 4 * 6], [0, 5, 3]);
  });
});

describe("a Fill with Shift", () => {
  it("erases each column with its own tile: open air under open air, and no floor under a solid tile", () => {
    const events = [action("tool", { tool: "fill" }), press(onTile(4, 4, 1), true), { type: EVENT_POINTER_MOVE, point: onTile(5, 4, 1) }, RELEASE];
    const { tilesData } = run(start(), events).history.present.map;

    assert.deepEqual([tilesData[4 + 4 * 6], tilesData[5 + 4 * 6]], [[5, 3, 3], [5, 0, 5]]);
  });
});

describe("a move to the border of the map", () => {
  it("is refused with the reason, and the entity stays", () => {
    const scene = buildScene();
    const state = run(createEditorState(5), [{ type: EVENT_SCENE, scene }, select(PEDESTRIAN)]);
    const refused = run(state, [action("entity-nudge", { tileI: -512, tileJ: 0 })]);

    assert.equal(
      refused.notice,
      "Cannot move pedestrian 8: the game moves an entity outside the columns 1 to 126 and the rows 1 to 94 to the other side of the map"
    );
    assert.equal(fieldOf(refused, pedestrianAt(8), 4), 640);
    assert.equal(run(state, [action("entity-nudge", { tileI: -256, tileJ: 0 })]).notice, "");
  });
});
