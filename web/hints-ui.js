import { CANVAS_LABELS, CONTROL_HINTS } from "./hints.js";

/*
  Shows a hint when the pointer rests on the element. label is for an element with no visible text.
*/
export const setHint = (element, hint, label = null) => {
  element.title = hint;

  if (label !== null) {
    element.setAttribute("aria-label", label);
  }
};

/*
  Gives each control of the page whose hint does not change its hint text, and each canvas with no tooltip its label
*/
export const applyControlHints = () => {
  Object.entries(CONTROL_HINTS).forEach(([id, { hint, label }]) =>
    setHint(document.querySelector(`#${id}`), hint, label)
  );
  Object.entries(CANVAS_LABELS).forEach(([id, label]) =>
    document.querySelector(`#${id}`).setAttribute("aria-label", label)
  );
};
