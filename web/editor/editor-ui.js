import { isFormField } from "../form-fields.js";
import { cloneHint, deleteHint, redoHint, saveHint, undoHint } from "../hints.js";
import { setHint } from "../hints-ui.js";
import {
  ACTION_CHECK,
  ACTION_ENTITY_CLONE,
  ACTION_ENTITY_DELETE,
  ACTION_LEVEL_DOWN,
  ACTION_LEVEL_UP,
  ACTION_REDO,
  ACTION_SAVE,
  ACTION_TOOL,
  ACTION_UNDO,
  editorActionForKey,
} from "./shortcuts.js";
import { TOOLS } from "./tools.js";

const SELECTED_CLASS = "selected";
const DIRTY_CLASS = "dirty";
const UNSAVED_TEXT = "Unsaved changes";

const ACTION_BUTTONS = [
  ["#undo", ACTION_UNDO],
  ["#redo", ACTION_REDO],
  ["#save", ACTION_SAVE],
  ["#check", ACTION_CHECK],
  ["#level-down", ACTION_LEVEL_DOWN],
  ["#level-up", ACTION_LEVEL_UP],
  ["#entity-clone", ACTION_ENTITY_CLONE],
  ["#entity-delete", ACTION_ENTITY_DELETE],
];

const toolButtons = document.querySelector("#tool-buttons");
const undoButton = document.querySelector("#undo");
const redoButton = document.querySelector("#redo");
const saveButton = document.querySelector("#save");
const cloneButton = document.querySelector("#entity-clone");
const deleteButton = document.querySelector("#entity-delete");
const saveStatus = document.querySelector("#save-status");
const levelLabel = document.querySelector("#level-label");
const hoverInfo = document.querySelector("#hover-info");
const selectionInfo = document.querySelector("#selection-info");
const editNotice = document.querySelector("#edit-notice");
const kindToggles = document.querySelectorAll("[data-entity-kind]");
const scriptsToggle = document.querySelector("#show-scripts");
const optionToggles = document.querySelectorAll("[data-view-option]");
const walkableToggle = document.querySelector("#show-walkable");
const goToInput = document.querySelector("#go-to");

const ENTER_KEY = "Enter";

const createToolButton = (toolHints) => ({ id, label }) => {
  const button = document.createElement("button");

  button.type = "button";
  button.dataset.tool = id;
  button.textContent = label;
  setHint(button, toolHints[id]);

  return button;
};

// A button that cannot act is disabled, and its hint then gives the reason
const setButtonState = (button, isEnabled, hint) => {
  button.disabled = !isEnabled;
  setHint(button, hint);
};

const isCommand = (event) => event.ctrlKey || event.metaKey;

// A letter typed in a selector or a field belongs to that field. A command such as Ctrl + S always belongs to the editor.
const isTypedInField = (event) => !isCommand(event) && isFormField(event);

/*
  The editor controls of the page. onAction(action) gets the actions of shortcuts.js, from the buttons and from the keys.
  onKindToggle(kind, isShown) follows the entity kind checkboxes and onScriptsToggle(isShown) the All scripts checkbox.
  onViewOption(option, isOn) follows the Walkable, Animate and View limits checkboxes and onGoTo(text) the Enter key
  in the Go to field. canShowWalkable is false when the tile types are missing: the Walkable checkbox is then disabled.
  The tool buttons come from the list of tools.js, with the hints of toolHints (see createToolHints in hints.js).
*/
export const createEditorUi = ({ toolHints, canShowWalkable, onAction, onKindToggle, onScriptsToggle, onViewOption, onGoTo }) => {
  const buttons = TOOLS.map(createToolButton(toolHints));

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

  scriptsToggle.addEventListener("change", () => {
    scriptsToggle.blur();
    onScriptsToggle(scriptsToggle.checked);
  });

  optionToggles.forEach((toggle) =>
    toggle.addEventListener("change", () => {
      toggle.blur();
      onViewOption(toggle.dataset.viewOption, toggle.checked);
    })
  );
  walkableToggle.disabled = !canShowWalkable;

  // The field loses the focus after Enter, so that the keys of the tools work again
  goToInput.addEventListener("keydown", (event) => {
    if (event.key !== ENTER_KEY) {
      return;
    }

    goToInput.blur();
    onGoTo(goToInput.value);
  });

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
    setButtonState(undoButton, canUndo, undoHint(canUndo));
    setButtonState(redoButton, canRedo, redoHint(canRedo));
    setButtonState(saveButton, canSave, saveHint(canSave));
    saveStatus.textContent = isDirty ? UNSAVED_TEXT : saveNote;
    saveStatus.classList.toggle(DIRTY_CLASS, isDirty);
  };

  // A reason is null when the action is possible for the selected entity. cloneNote is about the slot of the copy, or null.
  const setEntityActions = ({ cloneReason, deleteReason, cloneNote }) => {
    setButtonState(cloneButton, cloneReason === null, cloneHint(cloneReason, cloneNote));
    setButtonState(deleteButton, deleteReason === null, deleteHint(deleteReason));
  };

  return {
    setTool,
    setHistoryState,
    setEntityActions,
    setLevelSlice: (text) => { levelLabel.textContent = text; },
    setHoverInfo: (text) => { hoverInfo.textContent = text; },
    setSelectionInfo: (text) => { selectionInfo.textContent = text; },
    setNotice: (text) => { editNotice.textContent = text; },
    setScriptsShown: (isShown) => { scriptsToggle.checked = isShown; },
    setViewOptions: (options) => optionToggles.forEach((toggle) => { toggle.checked = options[toggle.dataset.viewOption]; }),
  };
};
