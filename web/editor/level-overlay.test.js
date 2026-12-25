import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, pedestrianAt, placeList, vehicleAt, writeScriptStep, writeUint16 } from "../../test-support/game-level.js";
import { describeOverlay, listShownScripts, listStepMarkers, pickStepMarker } from "./level-overlay.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const MAP = { zSize: 4 };
const SELECTED_COLOR = [1, 0.9, 0.2];
const OTHER_COLOR = [0.3, 0.85, 1];
const STEP_COLOR = [1, 0.55, 0.1];
const OBJECTIVE_COLOR = [1, 0.2, 0.2];

/*
  Pedestrian 0 on tile (1, 1) at 384, 384, 128. Its script: entry 1 walks to the half tile x 4, z 2, level 1
  (position 576, 320, 128, world point 192, -56), entry 2 uses vehicle 1, entry 3 has the type 8 at x 6, z 2
  (position 832, 320, 128, world point 224, -72).
  Pedestrian 1 on tile (2, 2) has a script of one step: entry 5 walks to x 1, z 1 (position 192, 192, 128).
  Objective 0 names pedestrian 1. Objective 1 is the position 640, 128, 256.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 1, 1, [pedestrianAt(0), vehicleAt(1)], [1, 2]);
  placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
  writeUint16(bytes, 32776 + 38, 8);
  writeUint16(bytes, 32776 + 40, 8);
  writeUint16(bytes, 32868 + 38, 40);
  writeUint16(bytes, 32868 + 40, 40);
  writeScriptStep(bytes, 1, { next: 16, x: 4, z: 2, level: 1, type: 1 });
  writeScriptStep(bytes, 2, { next: 24, link: 23596, type: 2 });
  writeScriptStep(bytes, 3, { x: 6, z: 2, level: 1, type: 8 });
  writeScriptStep(bytes, 5, { x: 1, z: 1, level: 1, type: 1 });
  writeUint16(bytes, 113974, 2);
  writeUint16(bytes, 113974 + 2, 94);
  writeUint16(bytes, 113988, 16);
  [640, 128, 256].forEach((value, position) => writeUint16(bytes, 113988 + 4 + position * 2, value));

  return bytes;
};

const WALK_1 = { tileI: 576, tileJ: 320, tileK: 128 };
const STEP_3 = { tileI: 832, tileJ: 320, tileK: 128 };
const WALK_5 = { tileI: 192, tileJ: 192, tileK: 128 };

describe("listShownScripts", () => {
  it("gives the script of the selected pedestrian only, or of each pedestrian when all are shown", () => {
    const level = buildLevel();

    assert.deepEqual(listShownScripts(level, PEDESTRIAN_0, false).map(({ ref }) => ref), [PEDESTRIAN_0]);
    assert.deepEqual(listShownScripts(level, null, false), []);
    assert.deepEqual(listShownScripts(level, { kind: "vehicle", index: 1 }, false), []);
    assert.deepEqual(listShownScripts(level, PEDESTRIAN_1, true).map(({ ref }) => ref), [PEDESTRIAN_0, PEDESTRIAN_1]);
  });
});

describe("listStepMarkers", () => {
  it("gives one marker for each step with a position: its owner, its place in the script and its position", () => {
    const markers = listStepMarkers(listShownScripts(buildLevel(), PEDESTRIAN_0, false));

    assert.deepEqual(
      markers.map(({ owner, order, step, position }) => [owner.index, order, step.index, step.type, position]),
      [[0, 0, 1, 1, WALK_1], [0, 2, 3, 8, STEP_3]]
    );
  });
});

describe("pickStepMarker", () => {
  const markers = listStepMarkers(listShownScripts(buildLevel(), PEDESTRIAN_1, true));

  it("finds the marker whose diamond of 16 x 8 pixels holds the point", () => {
    assert.equal(pickStepMarker(markers, MAP, { x: 192.5, y: -56.5 }).step.index, 1);
    assert.equal(pickStepMarker(markers, MAP, { x: 199, y: -56 }).step.index, 1);
    assert.equal(pickStepMarker(markers, MAP, { x: 192, y: -53 }).step.index, 1);
    assert.equal(pickStepMarker(markers, MAP, { x: 224, y: -72 }).step.index, 3);
  });

  it("finds the later of two markers at one place, which the viewer draws over the earlier one", () => {
    const twice = [{ ...markers[0], order: 7 }, { ...markers[0], order: 9 }];

    assert.equal(pickStepMarker(twice, MAP, { x: 192, y: -56 }).order, 9);
  });

  it("finds nothing outside the diamonds: past a corner, and in the corner of the box around one", () => {
    assert.equal(pickStepMarker(markers, MAP, { x: 201, y: -56 }), null);
    assert.equal(pickStepMarker(markers, MAP, { x: 192, y: -51 }), null);
    assert.equal(pickStepMarker(markers, MAP, { x: 198, y: -53 }), null);
  });
});

describe("describeOverlay", () => {
  it("draws the script of the selected pedestrian: a line from it to its first point, lines between the points, markers", () => {
    const level = buildLevel();

    const overlay = describeOverlay(level, listShownScripts(level, PEDESTRIAN_0, false), PEDESTRIAN_0);

    assert.deepEqual(overlay.lines, [
      { from: { tileI: 384, tileJ: 384, tileK: 128 }, to: WALK_1, color: SELECTED_COLOR },
      { from: WALK_1, to: STEP_3, color: SELECTED_COLOR },
    ]);
    assert.deepEqual(overlay.markers, [
      { position: WALK_1, color: SELECTED_COLOR },
      { position: STEP_3, color: STEP_COLOR },
    ]);
  });

  it("draws the scripts of the other pedestrians in a second colour, with no line from the pedestrian", () => {
    const level = buildLevel();

    const overlay = describeOverlay(level, listShownScripts(level, PEDESTRIAN_0, true), PEDESTRIAN_0);

    assert.deepEqual(overlay.lines.map(({ color }) => color), [SELECTED_COLOR, SELECTED_COLOR]);
    assert.deepEqual(overlay.markers.at(-1), { position: WALK_5, color: OTHER_COLOR });
    assert.equal(overlay.markers.length, 3);
  });

  it("puts a ring on the entity that an objective names and on the position of an objective", () => {
    const overlay = describeOverlay(buildLevel(), [], null);

    assert.deepEqual(overlay.rings, [
      { position: { tileI: 640, tileJ: 640, tileK: 128 }, color: OBJECTIVE_COLOR },
      { position: { tileI: 640, tileJ: 128, tileK: 256 }, color: OBJECTIVE_COLOR },
    ]);
    assert.deepEqual([overlay.lines, overlay.markers], [[], []]);
  });

  it("puts no ring for an objective with no target", () => {
    const level = buildLevel();
    writeUint16(level, 113974 + 2, 0);

    assert.equal(describeOverlay(level, [], null).rings.length, 1);
  });
});
