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

// With Shift these actions have no key: Shift is for an erase with the Fill tool
const NO_SHIFT_ACTIONS = new Set([ACTION_TOOL, ACTION_ENTITY_CLONE, ACTION_ENTITY_DELETE]);

// A key that stays down repeats. Each repeat of these actions would add or remove one more entity.
const NO_REPEAT_ACTIONS = new Set([ACTION_ENTITY_CLONE, ACTION_ENTITY_DELETE]);

// The keys of undo, redo and clone belong to a form field that has the focus
const FIELD_ACTIONS = new Set([ACTION_SAVE]);

const nudgeAction = ({ tileI, tileJ }, step) => ({ type: ACTION_ENTITY_NUDGE, tileI: tileI * step, tileJ: tileJ * step });

const findAction = ({ key, ctrlKey, metaKey, shiftKey, altKey }) => {
  if (altKey) {
    return null;
  }

  const isCommand = ctrlKey || metaKey;
  const direction = isCommand ? undefined : NUDGE_DIRECTIONS.get(key.toLowerCase());

  if (direction !== undefined) {
    return nudgeAction(direction, shiftKey ? ENTITY_UNITS_PER_TILE : ENTITY_NUDGE_STEP);
  }

  const action = actionsFor(isCommand, shiftKey).get(key.toLowerCase()) ?? null;

  return shiftKey && NO_SHIFT_ACTIONS.has(action?.type) ? null : action;
};

/*
  Returns the editor action of a keydown event, { type, tool? }, or null. Ctrl and Cmd are the same command key.
*/
export const editorActionForKey = (event) => {
  const action = findAction(event);

  return event.repeat && NO_REPEAT_ACTIONS.has(action?.type) ? null : action;
};

const NOT_AN_EDITOR_KEY = Object.freeze({ action: null, isEditorKey: false });

/*
  What the page does with a keydown event: { action, isEditorKey }. isInFormField is true when a selector or a field
  has the focus: only the save key then goes to the editor. The page stops the default action of an editor key, also
  when action is null because the key repeats.
*/
export const describeKeyPress = (event, isInFormField) => {
  const found = findAction(event);
  const isEditorKey = found !== null && (!isInFormField || FIELD_ACTIONS.has(found.type));

  return isEditorKey ? { action: editorActionForKey(event), isEditorKey } : NOT_AN_EDITOR_KEY;
};
