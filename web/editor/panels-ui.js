import { FIELD_DIRECTION, FIELD_HEALTH } from "../../parsers/game-fields.js";
import { NO_SELECTION_REASON, giveWeaponHint, removeWeaponHint } from "../hints.js";
import { setHint } from "../hints-ui.js";
import { createFormPanel } from "./panel-form-ui.js";

const SELECTED_CLASS = "selected";
const NO_ENTITY_NOTE = "Select an entity with the Entities tool.";
const NO_PEDESTRIAN_NOTE = "Select a pedestrian to see its weapons.";
const NO_WEAPON_NOTE = "This pedestrian carries no weapon.";
const NO_SCRIPT_NOTE = "Select a pedestrian to see its script or to make one.";
const FORM_NAMES = Object.freeze(["seat", "script", "objectives", "orders", "difficulty"]);
const NO_TEXT = "";

const find = (id) => document.querySelector(`#${id}`);

const root = find("side-panels");
const entityNote = find("entity-note");
const entityBody = find("entity-body");
const entityTitle = find("entity-title");
const entityRows = find("entity-rows");
const entityNotes = find("entity-notes");
const healthNote = find("health-note");
const directionInput = find("direction-value");
const directionButtons = find("direction-buttons");
const directionNote = find("direction-note");
const healthLabel = find("health-label");
const healthInput = find("health-value");
const healthRange = find("health-range");
const weaponsNote = find("weapons-note");
const weaponsList = find("weapons-list");
const weaponsGive = find("weapons-give");
const giveSelect = find("weapon-give-select");
const giveButton = find("weapon-give");
const scriptNote = find("script-note");
const tabs = [...document.querySelectorAll("#panel-tabs button")];
const tabPanels = [...document.querySelectorAll("#side-panels .panel")];

const createRowElements = (rows) => rows.flatMap(([label, value]) => [createElement("dt", label), createElement("dd", value)]);

const createElement = (tagName, text = NO_TEXT) => {
  const element = document.createElement(tagName);

  element.textContent = text;

  return element;
};

// A button that cannot act is disabled, and its hint then gives the reason
const createButton = (text, hint, isEnabled, onClick) => {
  const button = createElement("button", text);

  button.type = "button";
  button.disabled = !isEnabled;
  setHint(button, hint);
  button.addEventListener("click", onClick);

  return button;
};

const createItem = (text, ...children) => {
  const item = createElement("li");

  item.append(createElement("span", text), ...children);

  return item;
};

// A section draws again only when its data changed, so that a move of the pointer does not replace a button under it
const createSection = (render) => {
  let shownKey = null;
  let shownData = null;

  const set = (data) => {
    const key = JSON.stringify(data);

    if (key === shownKey) {
      return;
    }

    shownKey = key;
    shownData = data;
    render(data);
  };

  return { set, redraw: () => render(shownData) };
};

/*
  The panels of the page, from the data of panels.js. A row of tabs selects the panel that shows. The fields and
  the weapons of the selected entity have their own code here. The other panels are plain data that
  panel-form-ui.js writes. Each callback gives an edit to the editor: onField(field, value), onGiveWeapon(subtype),
  onRemoveWeapon(index), onEdit(edit), onArm(edit), onSelectEntity(ref), onShowPlace(position), onPanel(panel).
*/
export const createPanelsUi = ({ onField, onGiveWeapon, onRemoveWeapon, onEdit, onArm, onSelectEntity, onShowPlace, onPanel }) => {
  const forms = Object.fromEntries(
    FORM_NAMES.map((name) => [name, createFormPanel(find(`${name}-form`), { onEdit, onArm, onSelectEntity, onShowPlace })])
  );

  const createTurnButton = ({ value, label, hint }, direction) => {
    const button = createButton(label, hint, true, () => onField(FIELD_DIRECTION, value));

    button.dataset.direction = value;
    button.classList.toggle(SELECTED_CLASS, value === direction);

    return button;
  };

  const createLines = (lines) => lines.map((line) => createElement("div", line));

  const renderRows = (rows) => entityRows.replaceChildren(...createRowElements(rows));

  // The buttons follow the kind of the entity. The field is disabled for an entity that does not turn.
  const renderTurn = (direction, { reason, buttons, step, max, note }) => {
    directionInput.value = direction;
    directionInput.step = step;
    directionInput.max = max;
    directionInput.disabled = reason !== null;
    directionNote.textContent = note;
    directionButtons.replaceChildren(...buttons.map((button) => createTurnButton(button, direction)));
  };

  // A note tells why the game does not keep the health of the file: the field is then read-only
  const renderHealth = ({ label, value, min, max, note }) => {
    healthLabel.textContent = label;
    healthInput.value = value;
    healthInput.min = min;
    healthInput.max = max;
    healthInput.disabled = note !== null;
    healthRange.textContent = note === null ? `${min} to ${max}` : NO_TEXT;
    healthNote.textContent = note ?? NO_TEXT;
  };

  const entitySection = createSection((entity) => {
    entityNote.textContent = entity === null ? NO_ENTITY_NOTE : NO_TEXT;
    entityBody.hidden = entity === null;

    if (entity === null) {
      return;
    }

    entityTitle.textContent = entity.title;
    renderRows(entity.rows);
    entityNotes.replaceChildren(...createLines(entity.notes));
    renderTurn(entity.direction, entity.turn);
    renderHealth(entity.health);
  });

  const createWeaponItem = ({ index, text, removeReason }) =>
    createItem(text, createButton("Remove", removeWeaponHint(removeReason), removeReason === null, () => onRemoveWeapon(index)));

  const describeWeaponsNote = (weapons) => {
    if (weapons === null) {
      return [NO_PEDESTRIAN_NOTE];
    }

    return [...(weapons.items.length === 0 ? [NO_WEAPON_NOTE] : []), ...(weapons.note === null ? [] : [weapons.note])];
  };

  // The selector keeps its value when the new list still has it
  const renderSources = (sources) => {
    const selected = giveSelect.value;

    giveSelect.replaceChildren(...sources.map(({ subtype, text }) => new Option(text, subtype)));

    if (sources.some(({ subtype }) => String(subtype) === selected)) {
      giveSelect.value = selected;
    }
  };

  // The Give row is hidden with no pedestrian, and its button still has a hint
  const weaponsSection = createSection((weapons) => {
    const giveReason = weapons === null ? NO_SELECTION_REASON : weapons.giveReason;

    weaponsNote.replaceChildren(...createLines(describeWeaponsNote(weapons)));
    weaponsGive.hidden = weapons === null;
    weaponsList.replaceChildren(...(weapons?.items ?? []).map(createWeaponItem));
    renderSources(weapons?.sources ?? []);
    giveButton.disabled = giveReason !== null;
    setHint(giveButton, giveWeaponHint(giveReason, weapons?.items.length ?? 0));
  });

  const showOpenPanel = (openPanel) => {
    tabs.forEach((tab) => tab.classList.toggle(SELECTED_CLASS, tab.dataset.panel === openPanel));
    tabPanels.forEach((panel) => { panel.hidden = panel.dataset.panel !== openPanel; });
  };

  tabs.forEach((tab) => tab.addEventListener("click", () => onPanel(tab.dataset.panel)));

  // A refused value stays in the field after the edit, so the field takes the value of the level again
  const followField = (input, field) =>
    input.addEventListener("change", () => {
      input.blur();
      onField(field, Number(input.value));
      entitySection.redraw();
    });

  followField(directionInput, FIELD_DIRECTION);
  followField(healthInput, FIELD_HEALTH);
  giveButton.addEventListener("click", () => onGiveWeapon(Number(giveSelect.value)));

  // panels is the data of describePanels (panels.js), or null for a map with no level
  const setPanels = (panels) => {
    root.hidden = panels === null;

    if (panels === null) {
      return;
    }

    showOpenPanel(panels.openPanel);
    entitySection.set(panels.entity);
    weaponsSection.set(panels.weapons);
    scriptNote.textContent = panels.forms.script === null ? NO_SCRIPT_NOTE : NO_TEXT;
    FORM_NAMES.forEach((name) => forms[name].set(panels.forms[name]));
  };

  return { setPanels };
};
