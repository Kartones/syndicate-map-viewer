import { readPosition } from "../../parsers/game-edit.js";
import { entityOffset } from "../../parsers/game-links.js";
import { parseObjectives } from "../../parsers/game-objectives.js";
import { STEP_WALK, hasPosition, listScripts, stepPosition } from "../../parsers/game-scripts.js";
import { MARKER_HALF_HEIGHT, MARKER_HALF_WIDTH } from "../overlay-geometry.js";
import { projectPosition } from "../projection.js";
import { isSameRef } from "./entity-tools.js";

/*
  What the editor draws over the map for the scripts and the objectives of the level, and the picking of a step.
*/
const SELECTED_COLOR = Object.freeze([1, 0.9, 0.2]);
const OTHER_COLOR = Object.freeze([0.3, 0.85, 1]);
const STEP_COLOR = Object.freeze([1, 0.55, 0.1]);
const OBJECTIVE_COLOR = Object.freeze([1, 0.2, 0.2]);

/*
  The scripts that the editor draws: the one of the selected pedestrian, or each script of the level.
  A script is { ref, start, current, isSound, steps } (see parsers/game-scripts.js).
*/
export const listShownScripts = (level, selection, showsAll) =>
  listScripts(level).filter(({ ref }) => showsAll || isSameRef(ref, selection));

/*
  One marker for each step that has a position: { owner, order, step, position }, where order is the place of the
  step in its script, from 0
*/
export const listStepMarkers = (scripts) =>
  scripts.flatMap(({ ref, steps }) =>
    steps
      .map((step, order) => ({ owner: ref, order, step, position: stepPosition(step) }))
      .filter(({ step }) => hasPosition(step))
  );

const isInsideMarker = (centre, point) =>
  Math.abs(point.x - centre.x) / MARKER_HALF_WIDTH + Math.abs(point.y - centre.y) / MARKER_HALF_HEIGHT <= 1;

/*
  The marker under a world point, or null. The viewer draws a later marker over an earlier one, so the last one wins.
*/
export const pickStepMarker = (markers, map, point) =>
  markers.findLast(({ position }) => isInsideMarker(projectPosition(position, map), point)) ?? null;

const markerColor = (step, isSelected) => {
  if (step.type !== STEP_WALK) {
    return STEP_COLOR;
  }

  return isSelected ? SELECTED_COLOR : OTHER_COLOR;
};

const describeScript = (level, script, isSelected) => {
  const positions = listStepMarkers([script]).map(({ position }) => position);
  const color = isSelected ? SELECTED_COLOR : OTHER_COLOR;
  const points = isSelected ? [readPosition(level, entityOffset(script.ref)), ...positions] : positions;

  return {
    lines: points.slice(1).map((to, index) => ({ from: points[index], to, color })),
    markers: listStepMarkers([script]).map(({ step, position }) => ({ position, color: markerColor(step, isSelected) })),
  };
};

const objectivePosition = (level, { target, position }) =>
  target === null ? position : readPosition(level, entityOffset(target));

const describeRings = (level) =>
  parseObjectives(level)
    .map((objective) => objectivePosition(level, objective))
    .filter((position) => position !== null)
    .map((position) => ({ position, color: OBJECTIVE_COLOR }));

/*
  The overlay of the level for web/overlay-geometry.js: { lines, markers, rings }.
  A script is a line through its steps that have a position, with a marker on each one. The script of the selected
  pedestrian has its own colour and starts with a line from the pedestrian, so that a pedestrian that is far from
  its first point is easy to see. Each objective has a ring on its target.
*/
export const describeOverlay = (level, scripts, selection) => {
  const parts = scripts.map((script) => describeScript(level, script, isSameRef(script.ref, selection)));

  return {
    lines: parts.flatMap(({ lines }) => lines),
    markers: parts.flatMap(({ markers }) => markers),
    rings: describeRings(level),
  };
};
