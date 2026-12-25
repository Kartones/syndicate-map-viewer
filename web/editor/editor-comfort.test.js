import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { buildEmptyLevel, linkTo, pedestrianAt, placeList, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import {
  EVENT_ACTION,
  EVENT_GO_TO,
  EVENT_REPORT_CLOSE,
  EVENT_SCENE,
  EVENT_VIEW_OPTION,
  createEditorState,
  updateEditor,
} from "./editor-state.js";
import { describeEditor } from "./editor-view.js";
import { commit } from "./history.js";

const TILE_PIXELS = 64 * 48;
const OPAQUE_PIXEL = { transparent: false };
// The type of the tiles 0 and 1: None and Ground
const CONTEXT = {
  tileOpacity: [new Uint8Array(TILE_PIXELS), new Uint8Array(TILE_PIXELS).fill(1)],
  eraseTile: 0,
  emptyTiles: new Set([0]),
  tileTypes: [0, 5],
};
const FRAMES = new Map([[7, { width: 4, height: 3, originX: -2, originY: -3, pixels: new Array(12).fill(OPAQUE_PIXEL) }]]);
const PEDESTRIAN = { kind: "pedestrian", index: 0 };

/*
  A map of 4 x 4 columns and 2 levels of ground, where the column (2, 1) has a second ground tile on the first one.
  The level has pedestrian 0 on the tile (1, 1) and vehicle 0 on the tile (2, 2), at altitude 128 with frame 7.
*/
const buildMap = () => new TileMap(4, 2, 4, Array.from({ length: 16 }, (_, index) => (index === 6 ? [1, 1] : [1, 0])));

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 1, 1, [pedestrianAt(0)], [1]);
  placeList(bytes, 2, 2, [vehicleAt(0)], [2]);
  [pedestrianAt(0), vehicleAt(0)].forEach((offset) => writeUint16(bytes, offset + 16, 7));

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

const run = (state, events) =>
  events.reduce(
    (result, event) => {
      const next = updateEditor(result.state, event, CONTEXT);

      return { state: next.state, effects: [...result.effects, ...next.effects] };
    },
    { state, effects: [] }
  );

const action = (type, fields = {}) => ({ type: EVENT_ACTION, action: { type, ...fields } });
const goTo = (text) => ({ type: EVENT_GO_TO, text });
const start = (scene = buildScene()) => run(createEditorState(1), [{ type: EVENT_SCENE, scene }]).state;
const view = (state) => describeEditor(state, CONTEXT, CONTEXT.tileTypes);

describe("the view options", () => {
  it("are off at the start, and each one follows its checkbox", () => {
    const state = run(start(), [{ type: EVENT_VIEW_OPTION, option: "walkable", isOn: true }]).state;

    assert.deepEqual(view(start()).viewOptions, { walkable: false, animate: false });
    assert.deepEqual(view(state).viewOptions, { walkable: true, animate: false });
    assert.deepEqual(view(run(state, [{ type: EVENT_VIEW_OPTION, option: "animate", isOn: true }]).state).viewOptions, { walkable: true, animate: true });
  });
});

describe("the Go to field", () => {
  it("puts the centre of a column in the centre of the view, on the ground or on the named level", () => {
    assert.deepEqual(run(start(), [goTo("2,1")]).effects, [{ type: "centre", position: { tileI: 640, tileJ: 384, tileK: 0 } }]);
    assert.deepEqual(run(start(), [goTo("2, 1, 1")]).effects, [{ type: "centre", position: { tileI: 640, tileJ: 384, tileK: 128 } }]);
  });

  it("refuses a column, a row or a level that the map does not have: the notice gives the sizes", () => {
    ["4,1", "1,4", "1,1,2"].forEach((text) => {
      const result = run(start(), [goTo(text)]);

      assert.equal(result.state.notice, `Cannot go to ${text}: the map has 4 columns, 4 rows and 2 levels.`);
      assert.deepEqual(result.effects, []);
    });
  });

  it("selects an entity with the Entities tool and puts it in the centre of the view", () => {
    const result = run(start(), [goTo("vehicle 0")]);

    assert.deepEqual(result.state.selection, { kind: "vehicle", index: 0 });
    assert.equal(result.state.tool, "entities");
    assert.deepEqual(result.effects, [{ type: "centre", position: { tileI: 640, tileJ: 640, tileK: 128 } }]);
  });

  it("refuses a slot that is not in use and a text that names no place", () => {
    assert.equal(run(start(), [goTo("pedestrian 7")]).state.notice, "Cannot go to pedestrian 7: the level has no such entity.");
    assert.equal(
      run(start(), [goTo("door 3")]).state.notice,
      "Cannot go to \"door 3\": type a column and a row such as 64,48, or an entity such as pedestrian 8."
    );
    assert.deepEqual(run(start(), [goTo("pedestrian 7"), goTo("door 3")]).effects, []);
  });

  it("clears the notice of an earlier refusal", () => {
    assert.equal(run(start(), [goTo("door 3"), goTo("2,1")]).state.notice, "");
  });

  it("does nothing before a scene is loaded", () => {
    assert.deepEqual(run(createEditorState(1), [goTo("2,1")]).effects, []);
  });
});

describe("the check report", () => {
  const checked = run(start(), [action("check")]).state;

  it("is closed at the start, and the Check button opens it with the slot use and no problem", () => {
    assert.equal(view(start()).report, null);
    assert.deepEqual(view(checked).report, {
      slots: ["pedestrians 1/256", "vehicles 1/64", "objects 0/400", "weapons 0/512"],
      lines: [],
      summary: "Errors: 0. Warnings: 0. Information: 0.",
    });
  });

  it("follows each edit: a pedestrian that moves to a tile that is not a floor is in the report at once", () => {
    const events = [{ type: "entity-select", ref: PEDESTRIAN }, action("entity-nudge", { tileI: 256, tileJ: 0 })];
    const { report } = view(run(checked, events).state);

    assert.deepEqual(report.lines, [
      {
        severity: "info",
        text: "pedestrian 0 stands on a tile that is not a floor by the libsyndicate rule: tile 2, 1, level 0",
        ref: PEDESTRIAN,
      },
    ]);
    assert.equal(report.summary, "Errors: 0. Warnings: 0. Information: 1.");
  });

  it("closes with its Close button", () => {
    assert.equal(view(run(checked, [{ type: EVENT_REPORT_CLOSE }]).state).report, null);
  });

  it("says that a map with no level has nothing to check", () => {
    const { report } = view(run(start(buildScene(null)), [action("check")]).state);

    assert.deepEqual(report, { slots: [], lines: [], summary: "This scene has no level. The check reads a level file." });
  });
});

describe("the check before a save", () => {
  // The first objective names pedestrian 9, whose slot is not in use: a warning
  const withWarning = () => {
    const level = buildLevel();
    writeUint16(level, 113974, 2);
    writeUint16(level, 113974 + 2, linkTo(pedestrianAt(9)));

    return level;
  };

  // A state that no edit of the editor gives: the pedestrian, the first entity of its list, has a previous link
  const withNewBrokenLink = () => {
    const state = start();
    const level = buildLevel();
    writeUint16(level, pedestrianAt(0) + 2, linkTo(vehicleAt(0)));

    return { ...state, history: commit(state.history, { ...state.history.present, level }) };
  };

  it("saves with no question and keeps the report closed when the check finds no error and no warning", () => {
    const result = run(start(), [action("save")]);

    assert.equal(result.effects[0].confirmation, null);
    assert.equal(view(result.state).report, null);
  });

  it("opens the report for a warning, and still saves with no question", () => {
    const result = run(start(buildScene(withWarning())), [action("save")]);

    assert.equal(result.effects[0].type, "save");
    assert.equal(result.effects[0].confirmation, null);
    assert.deepEqual(view(result.state).report.lines, [
      { severity: "warning", text: "objective 1 names pedestrian 9, a slot that is not in use", ref: null },
    ]);
  });

  it("asks before it saves a level with a new broken link, and shows the error", () => {
    const result = run(withNewBrokenLink(), [action("save")]);

    assert.equal(
      result.effects[0].confirmation,
      "The check found 1 new broken link. The editor made it, and the game can fail with it. Save the files anyway?"
    );
    assert.deepEqual(view(result.state).report.lines[0], {
      severity: "error",
      text: "new broken link (head-prev) at pedestrian 0",
      ref: PEDESTRIAN,
    });
  });
});
