import { SELECT_FINDING_HINT } from "../hints.js";
import { setHint } from "../hints-ui.js";

const panel = document.querySelector("#check-panel");
const summary = document.querySelector("#check-summary");
const slots = document.querySelector("#check-slots");
const lines = document.querySelector("#check-lines");
const closeButton = document.querySelector("#check-close");

const SLOT_SEPARATOR = ", ";

const createElement = (tagName, text) => {
  const element = document.createElement(tagName);

  element.textContent = text;

  return element;
};

/*
  The panel with the check report, from the data of level-report.js. onClose() follows the Close button and
  onSelect(ref) a click on a line that names an entity.
*/
export const createReportPanel = ({ onClose, onSelect }) => {
  let shownKey = null;

  const createLineContent = ({ text, ref }) => {
    if (ref === null) {
      return createElement("span", text);
    }

    const button = createElement("button", text);

    button.type = "button";
    setHint(button, SELECT_FINDING_HINT);
    button.addEventListener("click", () => onSelect(ref));

    return button;
  };

  const createLine = (line) => {
    const item = document.createElement("li");

    item.classList.add(line.severity);
    item.append(createLineContent(line));

    return item;
  };

  const render = (report) => {
    summary.textContent = report.summary;
    slots.textContent = report.slots.join(SLOT_SEPARATOR);
    lines.replaceChildren(...report.lines.map(createLine));
  };

  closeButton.addEventListener("click", onClose);

  // report is the data of describeReport (level-report.js), or null while the report is closed
  const setReport = (report) => {
    const key = JSON.stringify(report);

    panel.hidden = report === null;

    if (report === null || key === shownKey) {
      return;
    }

    shownKey = key;
    render(report);
  };

  return { setReport };
};
