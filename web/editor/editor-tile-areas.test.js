import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { EVENT_ACTION, EVENT_HOVER, EVENT_POINTER_DOWN, EVENT_POINTER_MOVE, EVENT_POINTER_UP, EVENT_SCENE, createEditorState, updateEditor } from "./editor-state.js";
import { describeEditor } from "./editor-view.js";

const TILE_PIXELS = 64 * 48;
const EMPTY = 0;
const SOLID = 1;
const OTHER = 2;
const OPAQUE = new Uint8Array(TILE_PIXELS).fill(1);
const CONTEXT = { tileOpacity: [new Uint8Array(TILE_PIXELS), OPAQUE, OPAQUE], eraseTile: EMPTY, emptyTiles: new Set([EMPTY]) };

/*
  A map of 4 x 4 columns and 2 levels (base x 128), with the tile SOLID at level 0 of each column and the tile OTHER
  at level 1 of the column (3, 0), which is the "building". The pixel (160 + (x - z) * 32, 8 + (x + z) * 16), x right
  and y down, is on the top face of the level 0 tile of the column (x, z), and no tile in front of it covers it.
*/
const buildMap = (ySize = 2) => {
  const columns = Array.from({ length: 16 }, () => [SOLID, ...new Array(ySize - 1).fill(EMPTY)]);
  columns[3] = columns[3].with(1, OTHER);

  return new TileMap(4, ySize, 4, columns);
};

const buildScene = (map = buildMap()) => ({ mapName: "MAP01.DAT", levelName: null, map, level: null, composedFrames: new Map(), animation: null });
const topOf = (x, z) => ({ x: 160 + (x - z) * 32 + 0.5, y: -(8 + (x + z) * 16) - 0.5 });

const run = (state, events) => events.reduce((current, event) => updateEditor(current, event, CONTEXT).state, state);
const action = (type, fields = {}) => ({ type: EVENT_ACTION, action: { type, ...fields } });
const press = (x, z, fields = {}) => ({ type: EVENT_POINTER_DOWN, point: topOf(x, z), button: 0, isSpaceDown: false, ...fields });
const move = (x, z) => ({ type: EVENT_POINTER_MOVE, point: topOf(x, z) });
const hover = (x, z) => ({ type: EVENT_HOVER, point: topOf(x, z) });
const RELEASE = { type: EVENT_POINTER_UP };
const SELECT_OTHER = { type: "select-tile", tileNumber: OTHER };

const start = (scene = buildScene()) => run(createEditorState(SOLID), [{ type: EVENT_SCENE, scene }]);
const view = (state) => describeEditor(state, CONTEXT, null);
const level0 = (state) => view(state).map.tilesData.map((stack) => stack[0]);
const stackAt = (state, x, z) => view(state).map.tilesData[x + z * 4];

describe("the fill tool", () => {
  const dragged = run(start(), [SELECT_OTHER, action("tool", { tool: "fill" }), press(0, 0), move(2, 1)]);

  it("fills the rectangle of columns between the press and the pointer, at the level of the pressed tile, before the release", () => {
    assert.deepEqual(level0(dragged), [
      2, 2, 2, 1,
      2, 2, 2, 1,
      1, 1, 1, 1,
      1, 1, 1, 1,
    ]);
    assert.deepEqual(stackAt(dragged, 0, 0), [OTHER, EMPTY]);
    assert.equal(dragged.history.past.length, 0);
  });

  it("follows the pointer: a smaller rectangle gives back the tiles that it left", () => {
    assert.deepEqual(level0(run(dragged, [move(1, 0)])), [
      2, 2, 1, 1,
      1, 1, 1, 1,
      1, 1, 1, 1,
      1, 1, 1, 1,
    ]);
  });

  it("is one undo step for the whole rectangle", () => {
    const filled = run(dragged, [RELEASE]);
    const undone = run(filled, [action("undo")]);

    assert.equal(filled.history.past.length, 1);
    assert.deepEqual(level0(undone), new Array(16).fill(SOLID));
  });

  it("keeps the part of the rectangle that is inside the map when the pointer leaves the map", () => {
    const outside = run(start(), [SELECT_OTHER, action("tool", { tool: "fill" }), press(2, 2), move(9, 2)]);

    assert.deepEqual(level0(outside).slice(8, 12), [1, 1, 2, 2]);
  });

  it("highlights the tiles of the rectangle with the fill tile", () => {
    const small = run(start(), [SELECT_OTHER, action("tool", { tool: "fill" }), press(1, 1), move(2, 1)]);

    assert.deepEqual(view(small).highlights, [
      { x: 1, y: 0, z: 1, tileNumber: OTHER },
      { x: 2, y: 0, z: 1, tileNumber: OTHER },
    ]);
  });

  it("with Shift it fills with the erase tile, and highlights the tiles that it removes", () => {
    const erased = run(start(), [action("tool", { tool: "fill" }), press(1, 1, { isShiftDown: true }), move(2, 1)]);

    assert.deepEqual(level0(erased).slice(4, 8), [1, 0, 0, 1]);
    assert.deepEqual(view(erased).highlights, [
      { x: 1, y: 0, z: 1, tileNumber: SOLID },
      { x: 2, y: 0, z: 1, tileNumber: SOLID },
    ]);
  });

  it("does nothing for a press outside the tiles, and highlights the tile under the pointer before a press", () => {
    const state = run(start(), [action("tool", { tool: "fill" }), { ...press(0, 0), point: { x: 5000, y: 5000 } }, RELEASE]);

    assert.equal(state.history.past.length, 0);
    assert.deepEqual(view(run(state, [hover(3, 3)])).highlights, [{ x: 3, y: 0, z: 3, tileNumber: SOLID }]);
  });
});

describe("the block tool", () => {
  const copied = run(start(), [action("tool", { tool: "block" }), press(2, 1), move(3, 0), RELEASE]);

  it("copies the whole stacks of the dragged rectangle and makes no undo step", () => {
    assert.deepEqual(copied.clipboard, { xSize: 2, zSize: 2, stacks: [[SOLID, EMPTY], [SOLID, OTHER], [SOLID, EMPTY], [SOLID, EMPTY]] });
    assert.equal(copied.history.past.length, 0);
    assert.equal(copied.history.present.map, copied.scene.map);
  });

  it("highlights the tiles of the stacks that the drag copies", () => {
    const dragging = run(start(), [action("tool", { tool: "block" }), press(2, 1), move(3, 0)]);

    assert.deepEqual(view(dragging).highlights, [
      { x: 2, y: 0, z: 0, tileNumber: SOLID },
      { x: 3, y: 0, z: 0, tileNumber: SOLID },
      { x: 2, y: 0, z: 1, tileNumber: SOLID },
      { x: 3, y: 1, z: 0, tileNumber: OTHER },
      { x: 3, y: 0, z: 1, tileNumber: SOLID },
    ]);
  });

  it("shows a ghost of the block at the pointer, in paint order, without the tiles above the level slice", () => {
    const ghost = view(run(copied, [hover(0, 2)])).highlights;
    const sliced = view(run(copied, [action("level-down"), hover(0, 2)])).highlights;

    assert.deepEqual(ghost, [
      { x: 0, y: 0, z: 2, tileNumber: SOLID },
      { x: 1, y: 0, z: 2, tileNumber: SOLID },
      { x: 0, y: 0, z: 3, tileNumber: SOLID },
      { x: 1, y: 1, z: 2, tileNumber: OTHER },
      { x: 1, y: 0, z: 3, tileNumber: SOLID },
    ]);
    assert.equal(sliced.length, 4);
  });

  it("stamps the block with its top left column at the pressed column, one undo step for each stamp", () => {
    const stamped = run(copied, [press(0, 2), RELEASE, press(0, 0), RELEASE]);
    const undone = run(stamped, [action("undo")]);

    assert.deepEqual([stackAt(stamped, 1, 2), stackAt(stamped, 1, 0)], [[SOLID, OTHER], [SOLID, OTHER]]);
    assert.equal(stamped.history.past.length, 2);
    assert.deepEqual([stackAt(undone, 1, 2), stackAt(undone, 1, 0)], [[SOLID, OTHER], [SOLID, EMPTY]]);
  });

  it("keeps the block after a stamp, and Escape leaves the stamp mode before it clears a selection", () => {
    const stamped = run(copied, [press(0, 2), RELEASE]);
    const left = run(stamped, [action("selection-clear")]);
    const again = run(left, [press(1, 1), move(1, 1), RELEASE]);

    assert.equal(stamped.clipboard, copied.clipboard);
    assert.equal(left.clipboard, null);
    assert.equal(left.history.past.length, 1);
    assert.deepEqual(again.clipboard, { xSize: 1, zSize: 1, stacks: [[SOLID, EMPTY]] });
  });

  it("drops the block at a map with a different number of levels", () => {
    const other = run(copied, [{ type: EVENT_SCENE, scene: { ...buildScene(buildMap(3)), mapName: "MAP02.DAT" } }]);
    const same = run(copied, [{ type: EVENT_SCENE, scene: { ...buildScene(), mapName: "MAP02.DAT" } }]);

    assert.equal(other.clipboard, null);
    assert.equal(same.clipboard, copied.clipboard);
  });
});
