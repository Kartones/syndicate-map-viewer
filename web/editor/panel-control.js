/*
  One control of a panel as plain data (see describePanels in panels.js): a button, a number field, a selector, a
  checkbox or a text field. The page writes it to the DOM and sends its edit to the editor.
*/
export const CONTROL_BUTTON = "button";
export const CONTROL_NUMBER = "number";
export const CONTROL_SELECT = "select";
export const CONTROL_CHECKBOX = "checkbox";
export const CONTROL_TEXT = "text";

// The value of a selector that is a menu of actions: its first option has this value and names the menu
export const MENU_VALUE = "";

const DEFAULTS = Object.freeze({ reason: null, value: null, min: null, max: null, options: null, valueName: null, picks: false });

/*
  A control with each key of the panel data: { id, kind, label, hint, reason, value, min, max, options, edit,
  valueName, picks }. fields gives id, kind, label, hint and edit, and the keys that are not the default.
*/
export const createControl = (fields) => ({ ...DEFAULTS, ...fields });

/*
  An item of a list of a panel with each key of the panel data: { text, mark, target, notes, warnings, controls }
*/
export const createItem = (fields) => ({ mark: null, target: null, notes: [], warnings: [], controls: [], ...fields });

export const createSection = (fields) => ({ title: null, notes: [], warnings: [], items: [], controls: [], ...fields });

// A reason or a problem of a parser starts with a small letter and has no full stop: a line of a panel is a sentence
export const toSentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}${text.endsWith(".") ? "" : "."}`;
