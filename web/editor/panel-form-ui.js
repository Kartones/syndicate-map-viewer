import { leaveFieldOnEnter, releasePointerFocus } from "./field-focus.js";
import { CONTROL_CHECKBOX, CONTROL_NUMBER, CONTROL_SELECT, CONTROL_TEXT, MENU_VALUE } from "./panel-control.js";
import { listPanelNodes } from "./panel-nodes.js";
import { dataOf, patchChildren } from "./patch-nodes.js";

const BUTTON_SELECTOR = "button";
const TYPED_KINDS = Object.freeze([CONTROL_NUMBER, CONTROL_TEXT]);

// An option keeps the type of its value: the edit gets a number for a number
const VALUE_READERS = Object.freeze({
  [CONTROL_NUMBER]: (input) => Number(input.value),
  [CONTROL_TEXT]: (input) => input.value,
  [CONTROL_SELECT]: (select, { options }) => options[select.selectedIndex].value,
  [CONTROL_CHECKBOX]: (input) => input.checked,
});

const showValue = (input, { kind, value }) => {
  if (kind === CONTROL_CHECKBOX) {
    input.checked = value === true;

    return;
  }

  input.value = value ?? MENU_VALUE;
};

/*
  Writes a panel that is plain data to root (see panel-nodes.js) and sends the edits of its controls. onEdit(edit)
  sends an edit of the level, onArm(edit) arms an edit that the next click on the map sends, onSelectEntity(ref)
  selects an entity and onShowPlace(position) shows a place. A control sends its edit with its value under the name
  valueName.
  The page changes in place, and root has the event handlers. A press on a button takes the focus from a field, which
  sends the value of the field first: the button must still be on the page for the click.
*/
export const createFormPanel = (root, { onEdit, onArm, onSelectEntity, onShowPlace }) => {
  let shownKey = null;

  const followTarget = ({ ref, position }) => (ref === undefined ? onShowPlace(position) : onSelectEntity(ref));

  const pressButton = ({ edit, picks }) => (picks ? onArm(edit) : onEdit(edit));

  const handleClick = (event) => {
    const button = event.target.closest(BUTTON_SELECTOR);

    if (button === null) {
      return;
    }

    const { control, target } = dataOf(button);

    return target === undefined ? pressButton(control) : followTarget(target);
  };

  const sendValue = (input, control) => {
    const value = VALUE_READERS[control.kind](input, control);

    if (control.kind !== CONTROL_SELECT || value !== MENU_VALUE) {
      onEdit({ ...control.edit, [control.valueName]: value });
    }
  };

  // After the edit the control has the value of the level: the new one, or the old one when the editor refuses
  const handleChange = ({ target: input }) => {
    const { control } = dataOf(input);

    if (!TYPED_KINDS.includes(control.kind)) {
      releasePointerFocus(input);
    }

    sendValue(input, control);
    showValue(input, dataOf(input).control);
  };

  const handleKeyDown = (event) => {
    if (TYPED_KINDS.includes(dataOf(event.target)?.control?.kind)) {
      leaveFieldOnEnter(event);
    }
  };

  root.addEventListener("click", handleClick);
  root.addEventListener("change", handleChange);
  root.addEventListener("keydown", handleKeyDown);

  // The panel is written only when its data changed: a move of the pointer over the map changes none
  const set = (panel) => {
    const key = JSON.stringify(panel);

    if (key === shownKey) {
      return;
    }

    shownKey = key;
    patchChildren(root, listPanelNodes(panel));
  };

  return { set };
};
