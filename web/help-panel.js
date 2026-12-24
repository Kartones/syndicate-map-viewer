import { TOOLS } from "./editor/tools.js";
import { HELP_SECTIONS, HELP_TOOLS_TITLE, TOOL_HINTS } from "./hints.js";

const ESCAPE_KEY = "Escape";

const panel = document.querySelector("#help-panel");
const content = document.querySelector("#help-content");
const openButton = document.querySelector("#help-button");
const closeButton = document.querySelector("#help-close");

const createElement = (tagName, text) => {
  const element = document.createElement(tagName);

  element.textContent = text;

  return element;
};

const createSection = ({ title, lines }) => {
  const list = document.createElement("ul");

  list.replaceChildren(...lines.map((line) => createElement("li", line)));

  return [createElement("h2", title), list];
};

const toolsSection = () => ({
  title: HELP_TOOLS_TITLE,
  lines: TOOLS.map(({ id, label }) => `${label}: ${TOOL_HINTS[id]}`),
});

/*
  The help panel with the tools, the keys and the limits, from the texts of hints.js. It is closed at the start.
  The "?" button opens and closes it, and the Escape key closes it.
*/
export const createHelpPanel = () => {
  const setOpen = (isOpen) => {
    panel.hidden = !isOpen;
  };

  // In the capture phase: Escape closes the open help and does nothing more, such as a change of the selection
  const handleKeyDown = (event) => {
    if (event.key !== ESCAPE_KEY || panel.hidden) {
      return;
    }

    event.stopImmediatePropagation();
    event.preventDefault();
    setOpen(false);
  };

  content.replaceChildren(...[toolsSection(), ...HELP_SECTIONS].flatMap(createSection));
  openButton.addEventListener("click", () => setOpen(panel.hidden));
  closeButton.addEventListener("click", () => setOpen(false));
  window.addEventListener("keydown", handleKeyDown, { capture: true });
};
