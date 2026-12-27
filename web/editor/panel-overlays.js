import { describeDifficultyOverlay, listAgentMarks } from "./difficulty-panel.js";
import { describeObjectivesOverlay } from "./objectives-panel.js";
import { describeOrdersOverlay } from "./orders-panel.js";
import { describeScriptOverlay } from "./script-panel.js";

/*
  What the panels add to the overlay of the map (see level-overlay.js). The objectives and the selected script always
  show their parts. The orders and the agents of the computer players show theirs while their panel is open.
*/
export const PANEL_ENTITY = "entity";
export const PANEL_ORDERS = "orders";
export const PANEL_DIFFICULTY = "difficulty";

const NO_MARKS = Object.freeze([]);
const EMPTY = Object.freeze({ lines: [], markers: [], rings: [] });
const SHOWS_ALL = () => true;

const OPEN_PANEL_OVERLAYS = Object.freeze({
  [PANEL_ORDERS]: describeOrdersOverlay,
  [PANEL_DIFFICULTY]: describeDifficultyOverlay,
});

/*
  Joins overlays into one, in paint order
*/
export const mergeOverlays = (overlays) => ({
  lines: overlays.flatMap(({ lines = [] }) => lines),
  markers: overlays.flatMap(({ markers = [] }) => markers),
  rings: overlays.flatMap(({ rings = [] }) => rings),
});

// A part at a position that the level slice hides is not drawn. A line needs its two ends.
const filterShown = ({ lines, markers, rings }, shows) => ({
  lines: lines.filter(({ from, to }) => shows(from) && shows(to)),
  markers: markers.filter(({ position }) => shows(position)),
  rings: rings.filter(({ position }) => shows(position)),
});

/*
  The overlay of the panels: { lines, markers, rings }. openPanel is the id of the panel that shows, context is
  { selection, map, animation, tileTypes } and shows(position) is false for a position that the level slice hides.
  A marker with an edit can be dragged (see tools/entities-tool.js).
*/
export const describePanelOverlay = (level, openPanel, context, shows = SHOWS_ALL) => {
  const ofOpenPanel = OPEN_PANEL_OVERLAYS[openPanel]?.(level, context) ?? EMPTY;
  const parts = [describeObjectivesOverlay(level, context), describeScriptOverlay(level, context) ?? EMPTY, ofOpenPanel];

  return filterShown(mergeOverlays(parts), shows);
};

/*
  The pedestrians to mark on the minimap: [{ ref, player, color, position }] for the agents of the computer players
  while the Difficulty panel is open
*/
export const listMinimapMarks = (level, openPanel) => (openPanel === PANEL_DIFFICULTY ? listAgentMarks(level) : NO_MARKS);
