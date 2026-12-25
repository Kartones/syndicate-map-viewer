import { FIELD_DIRECTION, FIELD_HEALTH } from "../../parsers/game-fields.js";
import {
  NO_SELECTION_REASON,
  SELECT_TARGET_HINT,
  giveWeaponHint,
  removeWeaponHint,
  retargetHint,
} from "../hints.js";
import { setHint } from "../hints-ui.js";

const SELECTED_CLASS = "selected";
const CURRENT_CLASS = "current";
const CURRENT_SUFFIX = " (current)";
const NO_ENTITY_NOTE = "Select an entity with the Entities tool.";
const NO_PEDESTRIAN_NOTE = "Select a pedestrian to see its weapons.";
const NO_WEAPON_NOTE = "This pedestrian carries no weapon.";
const NO_SCRIPT_NOTE = "Select a pedestrian that has a script.";
const NO_OBJECTIVE_NOTE = "This level has no objective.";
const RULE_CLASS = "objective-rule";
const LEVEL_INFO_NOTE = "The setup of the computer players, at offset 114082 of the level file. The editor does not change it.";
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
const scriptSteps = find("script-steps");
const objectivesNote = find("objectives-note");
const objectivesList = find("objectives-list");
const levelInfoNote = find("level-info-note");
const levelInfoRows = find("level-info-rows");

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
  The panels of the page: the fields of the selected entity, its weapons, its script, the objectives of the level
  and the level information, from the data of panels.js. Each callback gives an edit to the editor:
  onField(field, value), onGiveWeapon(subtype), onRemoveWeapon(index), onRetarget(objectiveIndex), onSelectEntity(ref).
*/
export const createPanelsUi = ({ onField, onGiveWeapon, onRemoveWeapon, onRetarget, onSelectEntity }) => {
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

  const createStepItem = ({ text, isCurrent }) => {
    const item = createElement("li", isCurrent ? `${text}${CURRENT_SUFFIX}` : text);

    item.classList.toggle(CURRENT_CLASS, isCurrent);

    return item;
  };

  const scriptSection = createSection((script) => {
    const lines = script === null ? [NO_SCRIPT_NOTE] : script.lines;

    scriptNote.replaceChildren(...lines.map((line) => createElement("div", line)));
    scriptSteps.replaceChildren(...(script?.steps ?? []).map(createStepItem));
  });

  const createTarget = ({ target, targetText }) =>
    target === null
      ? createElement("span", targetText)
      : createButton(targetText, SELECT_TARGET_HINT, true, () => onSelectEntity(target));

  const createObjectiveItem = (objective) => {
    const { index, text, rule, target, retargetReason } = objective;
    const retarget = createButton("Set target", retargetHint(retargetReason), retargetReason === null, () => onRetarget(index));
    const ruleLine = createElement("div", rule);

    ruleLine.className = RULE_CLASS;

    return createItem(`${text}: `, createTarget(objective), ...(target === null ? [] : [retarget]), ruleLine);
  };

  const objectivesSection = createSection((objectives) => {
    objectivesNote.textContent = objectives.length === 0 ? NO_OBJECTIVE_NOTE : NO_TEXT;
    objectivesList.replaceChildren(...objectives.map(createObjectiveItem));
  });

  const levelInfoSection = createSection((rows) => levelInfoRows.replaceChildren(...createRowElements(rows)));

  levelInfoNote.textContent = LEVEL_INFO_NOTE;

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

    entitySection.set(panels.entity);
    weaponsSection.set(panels.weapons);
    scriptSection.set(panels.script);
    objectivesSection.set(panels.objectives);
    levelInfoSection.set(panels.levelInfo);
  };

  return { setPanels };
};
