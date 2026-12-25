import { ENTITY_NUDGE_STEP, ENTITY_UNITS_PER_LEVEL, ENTITY_UNITS_PER_TILE } from "../constants.js";
import { TOOLS } from "./tools.js";

export const ACTION_TOOL = "tool";
export const ACTION_UNDO = "undo";
export const ACTION_REDO = "redo";
export const ACTION_SAVE = "save";
export const ACTION_CHECK = "check";
export const ACTION_LEVEL_DOWN = "level-down";
export const ACTION_LEVEL_UP = "level-up";

export const ACTION_ENTITY_NUDGE = "entity-nudge";
export const ACTION_ENTITY_RAISE = "entity-raise";
export const ACTION_ENTITY_DELETE = "entity-delete";
export const ACTION_ENTITY_CLONE = "entity-clone";
export const ACTION_SELECTION_CLEAR = "selection-clear";


// An arrow key moves the selected entity along a tile axis, which is a diagonal of the screen
const NUDGE_DIRECTIONS = new Map([
  ["arrowright", { tileI: 1, tileJ: 0 }],
  ["arrowleft", { tileI: -1, tileJ: 0 }],
  ["arrowdown", { tileI: 0, tileJ: 1 }],
  ["arrowup", { tileI: 0, tileJ: -1 }],
]);

const PLAIN_ACTIONS = new Map([
  ["pageup", { type: ACTION_ENTITY_RAISE, tileK: ENTITY_UNITS_PER_LEVEL }],
  ["pagedown", { type: ACTION_ENTITY_RAISE, tileK: -ENTITY_UNITS_PER_LEVEL }],
  ["delete", { type: ACTION_ENTITY_DELETE }],
  ["backspace", { type: ACTION_ENTITY_DELETE }],
  ["escape", { type: ACTION_SELECTION_CLEAR }],
  ["c", { type: ACTION_ENTITY_CLONE }],
  ...TOOLS.map(({ id, key }) => [key, { type: ACTION_TOOL, tool: id }]),
  ["[", { type: ACTION_LEVEL_DOWN }],
  ["]", { type: ACTION_LEVEL_UP }],
]);

const COMMAND_ACTIONS = new Map([
  ["z", { type: ACTION_UNDO }],
  ["y", { type: ACTION_REDO }],
  ["s", { type: ACTION_SAVE }],
  ["d", { type: ACTION_ENTITY_CLONE }],
]);

const SHIFT_COMMAND_ACTIONS = new Map([["z", { type: ACTION_REDO }]]);

const actionsFor = (isCommand, shiftKey) => {
  if (!isCommand) {
    return PLAIN_ACTIONS;
  }

  return shiftKey ? SHIFT_COMMAND_ACTIONS : COMMAND_ACTIONS;
};

const nudgeAction = ({ tileI, tileJ }, step) => ({ type: ACTION_ENTITY_NUDGE, tileI: tileI * step, tileJ: tileJ * step });

/*
  Returns the editor action of a keydown event, { type, tool? }, or null. Ctrl and Cmd are the same command key.
*/
export const editorActionForKey = ({ key, ctrlKey, metaKey, shiftKey, altKey }) => {
  if (altKey) {
    return null;
  }

  const isCommand = ctrlKey || metaKey;
  const direction = isCommand ? undefined : NUDGE_DIRECTIONS.get(key.toLowerCase());

  if (direction !== undefined) {
    return nudgeAction(direction, shiftKey ? ENTITY_UNITS_PER_TILE : ENTITY_NUDGE_STEP);
  }

  return actionsFor(isCommand, shiftKey).get(key.toLowerCase()) ?? null;
};
