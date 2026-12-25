import { SELECT_TARGET_HINT, SHOW_PLACE_HINT } from "../hints.js";
import { setHint } from "../hints-ui.js";

/*
  Writes a panel that is plain data to the page. The panel modules (seat-panel.js, script-panel.js,
  objectives-panel.js, orders-panel.js and difficulty-panel.js) build this data:
    panel    { notes, warnings, sections: [{ title, notes, warnings, items, controls }] }
    item     { text, mark, target, notes, warnings, controls }. target is null, { ref } or { position }.
    control  { id, kind, label, hint, reason, value, min, max, options, edit, valueName, picks }
  A control sends its edit with its value under the name valueName. A control with a reason is disabled.
*/
const KIND_BUTTON = "button";
const KIND_NUMBER = "number";
const KIND_SELECT = "select";
const KIND_CHECKBOX = "checkbox";
const NOTE_CLASS = "panel-note";
const WARNING_CLASS = "panel-warning";
const SECTION_CLASS = "form-section";
const TITLE_CLASS = "panel-title";
const ROW_CLASS = "panel-row";
const TEXT_SIZE = 12;
const MENU_VALUE = "";

const createElement = (tagName, text = "", className = null) => {
  const element = document.createElement(tagName);

  element.textContent = text;

  if (className !== null) {
    element.className = className;
  }

  return element;
};

const createLines = (lines, className) => lines.map((line) => createElement("div", line, className));

const withLabel = (label, field) => {
  const wrapper = createElement("label", label === "" ? "" : `${label} `);

  wrapper.append(field);

  return wrapper;
};

const prepare = (element, { id, hint, reason }) => {
  element.id = id;
  element.disabled = reason !== null;
  setHint(element, hint);

  return element;
};

/*
  root is the element that holds the panel. onEdit(edit) sends an edit of the level, onArm(edit) arms an edit that
  the next click on the map sends, onSelectEntity(ref) selects an entity and onShowPlace(position) shows a place.
*/
export const createFormPanel = (root, { onEdit, onArm, onSelectEntity, onShowPlace }) => {
  let shownKey = null;
  let shownPanel = null;

  const sendValue = ({ edit, valueName }, value) => onEdit({ ...edit, [valueName]: value });

  const createButton = (control) => {
    const button = prepare(createElement("button", control.label), control);

    button.type = "button";
    button.addEventListener("click", () => (control.picks ? onArm(control.edit) : onEdit(control.edit)));

    return button;
  };

  // A refused value stays in the field after the edit, so the panel is written again
  const createInput = (control, type, readValue) => {
    const input = prepare(createElement("input"), control);

    input.type = type;
    input.value = control.value ?? "";
    input.addEventListener("change", () => {
      input.blur();
      sendValue(control, readValue(input));
      render(shownPanel);
    });

    return input;
  };

  const createNumber = (control) => {
    const input = createInput(control, "number", (field) => Number(field.value));

    input.min = control.min ?? "";
    input.max = control.max ?? "";

    return withLabel(control.label, input);
  };

  const createText = (control) => {
    const input = createInput(control, "text", (field) => field.value);

    input.size = TEXT_SIZE;

    return withLabel(control.label, input);
  };

  // An option keeps the type of its value: the edit gets a number for a number
  const createSelect = (control) => {
    const select = prepare(createElement("select"), control);

    select.replaceChildren(...control.options.map(({ value, text }) => new Option(text, value)));
    select.value = control.value ?? MENU_VALUE;
    select.addEventListener("change", () => {
      const { value } = control.options[select.selectedIndex];

      select.blur();
      select.value = control.value ?? MENU_VALUE;

      if (value !== MENU_VALUE) {
        sendValue(control, value);
      }
    });

    return withLabel(control.label, select);
  };

  const createCheckbox = (control) => {
    const input = prepare(createElement("input"), control);
    const wrapper = createElement("label");

    input.type = "checkbox";
    input.checked = control.value === true;
    input.addEventListener("change", () => {
      input.blur();
      sendValue(control, input.checked);
    });
    wrapper.append(input, ` ${control.label}`);

    return wrapper;
  };

  const CONTROL_BUILDERS = { [KIND_BUTTON]: createButton, [KIND_NUMBER]: createNumber, [KIND_SELECT]: createSelect, [KIND_CHECKBOX]: createCheckbox };

  const createControls = (controls) => {
    if (controls.length === 0) {
      return [];
    }

    const row = createElement("div", "", ROW_CLASS);

    row.append(...controls.map((control) => (CONTROL_BUILDERS[control.kind] ?? createText)(control)));

    return [row];
  };

  const createTargetButton = (text, hint, onClick) => {
    const button = createElement("button", text, "item-target");

    button.type = "button";
    setHint(button, hint);
    button.addEventListener("click", onClick);

    return button;
  };

  const createItemText = ({ text, target }) => {
    if (target === null) {
      return createElement("span", text);
    }

    return target.ref === undefined
      ? createTargetButton(text, SHOW_PLACE_HINT, () => onShowPlace(target.position))
      : createTargetButton(text, SELECT_TARGET_HINT, () => onSelectEntity(target.ref));
  };

  const createItem = (item) => {
    const element = createElement("li", "", item.mark);

    element.append(
      createItemText(item),
      ...createLines(item.notes, NOTE_CLASS),
      ...createLines(item.warnings, WARNING_CLASS),
      ...createControls(item.controls)
    );

    return element;
  };

  const createItems = (items) => {
    if (items.length === 0) {
      return [];
    }

    const list = createElement("ul", "", "form-items");

    list.append(...items.map(createItem));

    return [list];
  };

  const createSection = ({ title, notes, warnings, items, controls }) => {
    const section = createElement("div", "", SECTION_CLASS);

    section.append(
      ...(title === null ? [] : [createElement("div", title, TITLE_CLASS)]),
      ...createLines(notes, NOTE_CLASS),
      ...createLines(warnings, WARNING_CLASS),
      ...createItems(items),
      ...createControls(controls)
    );

    return section;
  };

  function render(panel) {
    if (panel === null) {
      root.replaceChildren();

      return;
    }

    root.replaceChildren(
      ...createLines(panel.notes, NOTE_CLASS),
      ...createLines(panel.warnings, WARNING_CLASS),
      ...panel.sections.map(createSection)
    );
  }

  // The panel is written again only when its data changed, so that a move of the pointer does not replace a control
  const set = (panel) => {
    const key = JSON.stringify(panel);

    if (key === shownKey) {
      return;
    }

    shownKey = key;
    shownPanel = panel;
    render(panel);
  };

  return { set };
};
