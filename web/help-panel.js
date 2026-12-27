import { TOOLS } from "./editor/tools.js";
import { HELP_SECTIONS, HELP_TOOLS_TITLE } from "./hints.js";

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

const toolsSection = (toolHints) => ({
  title: HELP_TOOLS_TITLE,
  lines: TOOLS.map(({ id, label }) => `${label}: ${toolHints[id]}`),
});

/*
  The help panel with the tools, the keys and the limits, from the texts of hints.js.
  The editor decides when it is open: onToggle() follows the "?" button and onClose() the Close button.
*/
export const createHelpPanel = ({ toolHints, onToggle, onClose }) => {
  content.replaceChildren(...[toolsSection(toolHints), ...HELP_SECTIONS].flatMap(createSection));
  openButton.addEventListener("click", onToggle);
  closeButton.addEventListener("click", onClose);

  return {
    setOpen: (isOpen) => { panel.hidden = !isOpen; },
  };
};
