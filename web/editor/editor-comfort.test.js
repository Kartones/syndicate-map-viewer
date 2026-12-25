import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import {
  buildEmptyLevel,
  linkTo,
  pedestrianAt,
  placeAgents,
  placeList,
  vehicleAt,
  writeUint16,
} from "../../test-support/game-level.js";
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
  The pedestrians 0 to 7 are agents (group 2), like in each game file. The pedestrians 1 to 7 are on the tile (3, 3).
*/
const buildMap = () => new TileMap(4, 2, 4, Array.from({ length: 16 }, (_, index) => (index === 6 ? [1, 1] : [1, 0])));

const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeAgents(bytes, 1, 1, [0]);
  placeAgents(bytes, 3, 3, [1, 2, 3, 4, 5, 6, 7]);
  placeList(bytes, 2, 2, [vehicleAt(0)], [2]);
  [0, 1, 2, 3, 4, 5, 6, 7].forEach((slot) => writeUint16(bytes, pedestrianAt(slot) + 16, 7));
  writeUint16(bytes, vehicleAt(0) + 16, 7);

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
  it("are off at the start, but the hidden option, and each one follows its checkbox", () => {
    const state = run(start(), [{ type: EVENT_VIEW_OPTION, option: "walkable", isOn: true }]).state;

    assert.deepEqual(view(start()).viewOptions, { walkable: false, animate: false, limits: false, hidden: true });
    assert.deepEqual(view(state).viewOptions, { walkable: true, animate: false, limits: false, hidden: true });
    assert.deepEqual(view(run(state, [{ type: EVENT_VIEW_OPTION, option: "animate", isOn: true }]).state).viewOptions, {
      walkable: true,
      animate: true,
      limits: false,
      hidden: true,
    });
  });

  // The view limits of the level are at 113962: min x 2, min y 1, max x 6, max y 5, which are half tiles
  const withLimits = () => {
    const level = buildLevel();
    [2, 1, 6, 5].forEach((value, position) => writeUint16(level, 113962 + position * 2, value));

    return level;
  };

  it("draw the view limits of the level on the map and give their rectangle to the minimap, only when the option is on", () => {
    const off = start(buildScene(withLimits()));
    const on = run(off, [{ type: EVENT_VIEW_OPTION, option: "limits", isOn: true }]).state;

    assert.deepEqual([view(off).viewLimits, view(off).overlay.lines], [null, []]);
    assert.deepEqual(view(on).viewLimits, { minX: 1, minZ: 0.5, maxX: 3, maxZ: 2.5 });
    assert.deepEqual(view(on).overlay.lines.map(({ from }) => from), [
      { tileI: 256, tileJ: 128, tileK: 0 },
      { tileI: 768, tileJ: 128, tileK: 0 },
      { tileI: 768, tileJ: 640, tileK: 0 },
      { tileI: 256, tileJ: 640, tileK: 0 },
    ]);
  });

  it("have no view limits for a map with no level", () => {
    const state = run(start(buildScene(null)), [{ type: EVENT_VIEW_OPTION, option: "limits", isOn: true }]).state;

    assert.deepEqual([view(state).viewLimits, view(state).overlay.lines], [null, []]);
  });
});

describe("the slot of a clone", () => {
  // Pedestrian 9 is a civilian (group 1) on the tile (2, 1). The slot 3 of the block of the human player is free.
  const withCivilian = () => {
    const level = buildEmptyLevel();

    placeAgents(level, 1, 1, [0]);
    placeAgents(level, 3, 3, [1, 2, 4, 5, 6, 7]);
    placeList(level, 2, 1, [pedestrianAt(9)], [1]);
    level[pedestrianAt(9) + 28] = 1;
    [0, 1, 2, 4, 5, 6, 7, 9].forEach((slot) => writeUint16(level, pedestrianAt(slot) + 16, 7));

    return level;
  };
  const NOTE = "A clone goes to pedestrian slot 3. From the game code, the slots 0 to 3 are the squad, and the game deletes the pedestrians of the slots 4 to 7.";
  const select = (ref) => ({ type: "entity-select", ref });
  const CIVILIAN = { kind: "pedestrian", index: 9 };

  it("is never a slot from 0 to 7 for a pedestrian of a later slot: the clone goes to slot 8, with no note", () => {
    const state = run(start(buildScene(withCivilian())), [select(CIVILIAN)]).state;
    const cloned = run(state, [action("entity-clone")]).state;

    assert.equal(view(state).selectionInfo.endsWith("| pedestrians 8/256"), true, view(state).selectionInfo);
    assert.equal(view(state).entityActions.cloneNote, null);
    assert.deepEqual(cloned.selection, { kind: "pedestrian", index: 8 });
  });

  it("is in the selection bar and in the data of the Clone button for an agent of the slots 0 to 7, whose clone goes to slot 3", () => {
    const state = run(start(buildScene(withCivilian())), [select(PEDESTRIAN)]).state;
    const shown = view(state);

    assert.equal(shown.selectionInfo.endsWith(`| pedestrians 8/256 | ${NOTE}`), true, shown.selectionInfo);
    assert.deepEqual(shown.entityActions, { cloneReason: null, deleteReason: null, cloneNote: NOTE });
    assert.deepEqual(run(state, [action("entity-clone")]).state.selection, { kind: "pedestrian", index: 3 });
  });

  it("has no note for a vehicle", () => {
    const vehicle = view(run(start(buildScene(withCivilian())), [select({ kind: "vehicle", index: 0 })]).state);

    assert.equal(vehicle.entityActions.cloneNote, null);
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
    assert.equal(run(start(), [goTo("pedestrian 8")]).state.notice, "Cannot go to pedestrian 8: the level has no such entity.");
    assert.equal(
      run(start(), [goTo("door 3")]).state.notice,
      "Cannot go to \"door 3\": type a column and a row such as 64,48, or an entity such as pedestrian 8."
    );
    assert.deepEqual(run(start(), [goTo("pedestrian 8"), goTo("door 3")]).effects, []);
  });

  it("goes to a column or a row on the border of the map, and the notice says that the place is not for entities", () => {
    const result = run(start(), [goTo("2,0")]);

    assert.equal(
      result.state.notice,
      "Column 2, row 0 is on the border of the map: the game moves an entity outside the columns 1 to 126 and the rows 1 to 94 to the other side of the map."
    );
    assert.deepEqual(result.effects, [{ type: "centre", position: { tileI: 640, tileJ: 128, tileK: 0 } }]);
    assert.match(run(start(), [goTo("0,2")]).state.notice, /^Column 0, row 2 is on the border of the map/);
  });

  it("clears the notice of an earlier refusal", () => {
    assert.equal(run(start(), [goTo("door 3"), goTo("2,1")]).state.notice, "");
  });

  it("does nothing before a scene is loaded", () => {
    assert.deepEqual(run(createEditorState(1), [goTo("2,1")]).effects, []);
  });
});

// The small level of these tests has no objective, which the report tells
const NO_OBJECTIVE_LINE = {
  severity: "info",
  text: "the level has no objective. From the game code, the 8 entries then get the status 1 and the mission succeeds at once. The loaded file has this already.",
  ref: null,
};

describe("the check report", () => {
  const checked = run(start(), [action("check")]).state;

  it("is closed at the start, and the Check button opens it with the slot use and no problem", () => {
    assert.equal(view(start()).report, null);
    assert.deepEqual(view(checked).report, {
      slots: ["pedestrians 8/256", "vehicles 1/64", "objects 0/400", "weapons 0/512"],
      lines: [NO_OBJECTIVE_LINE],
      summary: "Errors: 0. Warnings: 0. Information: 1.",
    });
  });

  it("follows each edit: a pedestrian that moves into a solid tile is in the report at once", () => {
    const events = [{ type: "entity-select", ref: PEDESTRIAN }, action("entity-nudge", { tileI: 256, tileJ: 0 })];
    const { report } = view(run(checked, events).state);

    assert.deepEqual(report.lines, [
      NO_OBJECTIVE_LINE,
      {
        severity: "info",
        text: "pedestrian 0 does not stand on a floor by the floor function of the game code: tile 2, 1, altitude 128, floor at 256",
        ref: PEDESTRIAN,
      },
    ]);
    assert.equal(report.summary, "Errors: 0. Warnings: 0. Information: 2.");
  });

  it("closes with its Close button", () => {
    assert.equal(view(run(checked, [{ type: EVENT_REPORT_CLOSE }]).state).report, null);
  });

  it("closes with Escape before the selection is cleared, and after the help", () => {
    const open = run(checked, [{ type: "entity-select", ref: PEDESTRIAN }, { type: "help-toggle" }]).state;
    const [once, twice, thrice] = [1, 2, 3].map((count) => run(open, new Array(count).fill(action("selection-clear"))).state);
    const shown = (state) => [state.isHelpOpen, state.isReportOpen, state.selection];

    assert.deepEqual(shown(once), [false, true, PEDESTRIAN]);
    assert.deepEqual(shown(twice), [false, false, PEDESTRIAN]);
    assert.deepEqual(shown(thrice), [false, false, null]);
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
      {
        severity: "warning",
        text: "objective 1 names pedestrian 9, a slot that is not in use. From the game code, this objective never completes. The loaded file has this already.",
        ref: null,
      },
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
