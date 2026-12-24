import { TOOLS } from "./tools.js";

export const ACTION_TOOL = "tool";
export const ACTION_UNDO = "undo";
export const ACTION_REDO = "redo";
export const ACTION_SAVE = "save";
export const ACTION_LEVEL_DOWN = "level-down";
export const ACTION_LEVEL_UP = "level-up";

const PLAIN_ACTIONS = new Map([
  ...TOOLS.map(({ id, key }) => [key, { type: ACTION_TOOL, tool: id }]),
  ["[", { type: ACTION_LEVEL_DOWN }],
  ["]", { type: ACTION_LEVEL_UP }],
]);

const COMMAND_ACTIONS = new Map([
  ["z", { type: ACTION_UNDO }],
  ["y", { type: ACTION_REDO }],
  ["s", { type: ACTION_SAVE }],
]);

const SHIFT_COMMAND_ACTIONS = new Map([["z", { type: ACTION_REDO }]]);

const actionsFor = (isCommand, shiftKey) => {
  if (!isCommand) {
    return PLAIN_ACTIONS;
  }

  return shiftKey ? SHIFT_COMMAND_ACTIONS : COMMAND_ACTIONS;
};

/*
  Returns the editor action of a keydown event, { type, tool? }, or null. Ctrl and Cmd are the same command key.
*/
export const editorActionForKey = ({ key, ctrlKey, metaKey, shiftKey, altKey }) => {
  if (altKey) {
    return null;
  }

  return actionsFor(ctrlKey || metaKey, shiftKey).get(key.toLowerCase()) ?? null;
};
