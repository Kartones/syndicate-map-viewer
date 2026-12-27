import { SELECT_TARGET_HINT, SHOW_PLACE_HINT } from "../hints.js";
import { CONTROL_BUTTON, CONTROL_CHECKBOX, CONTROL_NUMBER, CONTROL_SELECT, CONTROL_TEXT, MENU_VALUE } from "./panel-control.js";

/*
  Turns a panel that is plain data into the nodes of patch-nodes.js. The panel modules (seat-panel.js, script-panel.js,
  objectives-panel.js, orders-panel.js and difficulty-panel.js) build this data:
    panel    { notes, warnings, sections: [{ title, notes, warnings, items, controls }] }
    item     { text, mark, target, notes, warnings, controls }. target is null, { ref } or { position }.
    control  { id, kind, label, hint, reason, value, min, max, options, edit, valueName, picks }
  A control with a reason is disabled. The data of the node of a control is { control }, and the data of a line that
  selects an entity or shows a place is { target }.
  The key of a control is its id. An item and a section have the key of their last control, so that a control stays on
  the page when a note comes or goes and when its item moves.
*/
const NOTE_CLASS = "panel-note";
const WARNING_CLASS = "panel-warning";
const SECTION_CLASS = "form-section";
const TITLE_CLASS = "panel-title";
const ROW_CLASS = "panel-row";
const ITEMS_CLASS = "form-items";
const TARGET_CLASS = "item-target";
const TEXT_SIZE = 12;
const NO_LIMIT = "";

const createNode = (tag, key, props = {}, children = [], data = null) => ({ key, tag, props, children, data });

const listLines = (lines, className) => lines.map((line, position) => createNode("div", `${className}-${position}`, { className }, [line]));

const withLabel = ({ id, label }, field) => createNode("label", `label-${id}`, {}, label === "" ? [field] : [`${label} `, field]);

const createField = (tag, control, props, children = []) => {
  const { id, hint, reason } = control;

  return createNode(tag, id, { id, title: hint, disabled: reason !== null, ...props }, children, { control });
};

const createButton = (control) => createField("button", control, { type: "button" }, [control.label]);

const createNumber = (control) => {
  const { min, max, value } = control;

  return withLabel(control, createField("input", control, { type: "number", min: min ?? NO_LIMIT, max: max ?? NO_LIMIT, value: value ?? "" }));
};

const createText = (control) => withLabel(control, createField("input", control, { type: "text", size: TEXT_SIZE, value: control.value ?? "" }));

const createSelect = (control) => {
  const options = control.options.map(({ value, text }) => createNode("option", `option-${value}`, { value }, [text]));

  return withLabel(control, createField("select", control, { value: control.value ?? MENU_VALUE }, options));
};

const createCheckbox = (control) => {
  const field = createField("input", control, { type: "checkbox", checked: control.value === true });

  return createNode("label", `label-${control.id}`, {}, [field, ` ${control.label}`]);
};

const CONTROL_BUILDERS = Object.freeze({
  [CONTROL_BUTTON]: createButton,
  [CONTROL_NUMBER]: createNumber,
  [CONTROL_SELECT]: createSelect,
  [CONTROL_CHECKBOX]: createCheckbox,
  [CONTROL_TEXT]: createText,
});

const listControlRow = (controls) =>
  controls.length === 0 ? [] : [createNode("div", "controls", { className: ROW_CLASS }, controls.map((control) => CONTROL_BUILDERS[control.kind](control)))];

const createItemText = ({ text, target }) => {
  if (target === null) {
    return createNode("span", "text", {}, [text]);
  }

  const title = target.ref === undefined ? SHOW_PLACE_HINT : SELECT_TARGET_HINT;

  return createNode("button", "text", { type: "button", className: TARGET_CLASS, title }, [text], { target });
};

const createItem = (item, position) =>
  createNode("li", item.controls.at(-1)?.id ?? `item-${position}`, { className: item.mark ?? "" }, [
    createItemText(item),
    ...listLines(item.notes, NOTE_CLASS),
    ...listLines(item.warnings, WARNING_CLASS),
    ...listControlRow(item.controls),
  ]);

const listItems = (items) => (items.length === 0 ? [] : [createNode("ul", "items", { className: ITEMS_CLASS }, items.map(createItem))]);

const createSection = ({ title, notes, warnings, items, controls }, position) =>
  createNode("div", controls.at(-1)?.id ?? `section-${position}`, { className: SECTION_CLASS }, [
    ...(title === null ? [] : [createNode("div", "title", { className: TITLE_CLASS }, [title])]),
    ...listLines(notes, NOTE_CLASS),
    ...listLines(warnings, WARNING_CLASS),
    ...listItems(items),
    ...listControlRow(controls),
  ]);

/*
  The nodes of a panel, or no node for null
*/
export const listPanelNodes = (panel) =>
  panel === null
    ? []
    : [...listLines(panel.notes, NOTE_CLASS), ...listLines(panel.warnings, WARNING_CLASS), ...panel.sections.map(createSection)];
