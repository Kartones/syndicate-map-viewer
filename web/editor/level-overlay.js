import { readPosition } from "../../parsers/game-edit.js";
import { entityOffset } from "../../parsers/game-links.js";
import { parseObjectives } from "../../parsers/game-objectives.js";
import { STEP_WALK, hasPosition, listScripts, stepPosition } from "../../parsers/game-scripts.js";
import { MARKER_HALF_HEIGHT, MARKER_HALF_WIDTH } from "../overlay-geometry.js";
import { projectPosition } from "../projection.js";
import { describeLimitLines } from "../view-limits.js";
import { isSameRef } from "./entity-tools.js";

/*
  What the editor draws over the map for the scripts and the objectives of the level, and the picking of a step.
*/
const SELECTED_COLOR = Object.freeze([1, 0.9, 0.2]);
const OTHER_COLOR = Object.freeze([0.3, 0.85, 1]);
const STEP_COLOR = Object.freeze([1, 0.55, 0.1]);
const OBJECTIVE_COLOR = Object.freeze([1, 0.2, 0.2]);

/*
  The scripts that the editor draws: the one of the selected pedestrian, or each script of the level with the one
  of the selected pedestrian last, so that it is over the other scripts.
  A script is { ref, start, current, isSound, steps } (see parsers/game-scripts.js).
*/
export const listShownScripts = (level, selection, showsAll) => {
  const scripts = listScripts(level);
  const selected = scripts.filter(({ ref }) => isSameRef(ref, selection));

  return showsAll ? [...scripts.filter((script) => !selected.includes(script)), ...selected] : selected;
};

const SHOWS_ALL = () => true;

/*
  One marker for each step that has a position: { owner, order, step, position }, where order is the place of the
  step in its script, from 0. shows(position) is false for a position that the level slice hides.
*/
export const listStepMarkers = (scripts, shows = SHOWS_ALL) =>
  scripts.flatMap(({ ref, steps }) =>
    steps
      .map((step, order) => ({ owner: ref, order, step, position: stepPosition(step) }))
      .filter(({ step, position }) => hasPosition(step) && shows(position))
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

// A line whose end is hidden is hidden too
const describeLines = (points, shows, color, isOnTop) =>
  points
    .slice(1)
    .map((to, index) => ({ from: points[index], to, color, isOnTop }))
    .filter(({ from, to }) => shows(from) && shows(to));

const describeScript = (level, script, isSelected, shows) => {
  const positions = listStepMarkers([script]).map(({ position }) => position);
  const color = isSelected ? SELECTED_COLOR : OTHER_COLOR;
  const points = isSelected ? [readPosition(level, entityOffset(script.ref)), ...positions] : positions;

  return {
    lines: describeLines(points, shows, color, isSelected),
    markers: listStepMarkers([script], shows).map(({ step, position }) => ({
      position,
      color: markerColor(step, isSelected),
      isOnTop: isSelected,
    })),
  };
};

const objectivePosition = (level, { target, position }) =>
  target === null ? position : readPosition(level, entityOffset(target));

const describeRings = (level, shows) =>
  parseObjectives(level)
    .map((objective) => objectivePosition(level, objective))
    .filter((position) => position !== null && shows(position))
    .map((position) => ({ position, color: OBJECTIVE_COLOR }));

/*
  The overlay of the level for web/overlay-geometry.js: { lines, markers, rings }.
  A script is a line through its steps that have a position, with a marker on each one. The script of the selected
  pedestrian has its own colour and starts with a line from the pedestrian, so that a pedestrian that is far from
  its first point is easy to see, and its parts are on top of the other parts. Each objective has a ring on its
  target. shows(position) is false for a position that the level slice hides: its marker, its ring and the lines
  that end at it are not drawn. viewLimits is the rectangle of the view limits to draw (web/view-limits.js), or null.
*/
export const describeOverlay = (level, scripts, selection, shows = SHOWS_ALL, viewLimits = null) => {
  const parts = scripts.map((script) => describeScript(level, script, isSameRef(script.ref, selection), shows));

  return {
    lines: [...describeLimitLines(viewLimits), ...parts.flatMap(({ lines }) => lines)],
    markers: parts.flatMap(({ markers }) => markers),
    rings: describeRings(level, shows),
  };
};
