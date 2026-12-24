import {
  ACTION_LEVEL_DOWN,
  ACTION_LEVEL_UP,
  ACTION_REDO,
  ACTION_SAVE,
  ACTION_TOOL,
  ACTION_UNDO,
  editorActionForKey,
} from "./shortcuts.js";
import { TOOLS } from "./tools.js";

const TEXT_FIELD_SELECTOR = "select, input, textarea";
const SELECTED_CLASS = "selected";
const DIRTY_CLASS = "dirty";
const UNSAVED_TEXT = "Unsaved changes";

const ACTION_BUTTONS = [
  ["#undo", ACTION_UNDO],
  ["#redo", ACTION_REDO],
  ["#save", ACTION_SAVE],
  ["#level-down", ACTION_LEVEL_DOWN],
  ["#level-up", ACTION_LEVEL_UP],
];

const toolButtons = document.querySelector("#tool-buttons");
const undoButton = document.querySelector("#undo");
const redoButton = document.querySelector("#redo");
const saveButton = document.querySelector("#save");
const saveStatus = document.querySelector("#save-status");
const levelLabel = document.querySelector("#level-label");
const hoverInfo = document.querySelector("#hover-info");
const selectionInfo = document.querySelector("#selection-info");
const editNotice = document.querySelector("#edit-notice");
const kindToggles = document.querySelectorAll("[data-entity-kind]");

const createToolButton = ({ id, label, key, hint }) => {
  const button = document.createElement("button");

  button.type = "button";
  button.dataset.tool = id;
  button.textContent = label;
  button.title = `${hint} (${key.toUpperCase()})`;

  return button;
};

const isCommand = (event) => event.ctrlKey || event.metaKey;

// A letter typed in a selector or a field belongs to that field. A command such as Ctrl + S always belongs to the editor.
const isTypedInField = (event) => !isCommand(event) && (event.target.matches?.(TEXT_FIELD_SELECTOR) ?? false);

/*
  The editor controls of the page. onAction(action) gets the actions of shortcuts.js, from the buttons and from the keys.
  onKindToggle(kind, isShown) follows the entity kind checkboxes.
*/
export const createEditorUi = ({ onAction, onKindToggle }) => {
  const buttons = TOOLS.map(createToolButton);

  toolButtons.replaceChildren(...buttons);
  buttons.forEach((button) =>
    button.addEventListener("click", () => onAction({ type: ACTION_TOOL, tool: button.dataset.tool }))
  );

  ACTION_BUTTONS.forEach(([selector, type]) =>
    document.querySelector(selector).addEventListener("click", () => onAction({ type }))
  );

  // A checkbox that keeps the focus would get the space key of space + drag and would stop the tool keys
  kindToggles.forEach((toggle) =>
    toggle.addEventListener("change", () => {
      toggle.blur();
      onKindToggle(toggle.dataset.entityKind, toggle.checked);
    })
  );

  window.addEventListener("keydown", (event) => {
    const action = isTypedInField(event) ? null : editorActionForKey(event);

    if (action === null) {
      return;
    }

    event.preventDefault();
    onAction(action);
  });

  const setTool = (tool) => {
    buttons.forEach((button) => button.classList.toggle(SELECTED_CLASS, button.dataset.tool === tool));
    document.body.dataset.tool = tool;
  };

  const setHistoryState = ({ canUndo, canRedo, canSave, isDirty, saveNote }) => {
    undoButton.disabled = !canUndo;
    redoButton.disabled = !canRedo;
    saveButton.disabled = !canSave;
    saveStatus.textContent = isDirty ? UNSAVED_TEXT : saveNote;
    saveStatus.classList.toggle(DIRTY_CLASS, isDirty);
  };

  return {
    setTool,
    setHistoryState,
    setLevelSlice: (text) => { levelLabel.textContent = text; },
    setHoverInfo: (text) => { hoverInfo.textContent = text; },
    setSelectionInfo: (text) => { selectionInfo.textContent = text; },
    setNotice: (text) => { editNotice.textContent = text; },
  };
};
