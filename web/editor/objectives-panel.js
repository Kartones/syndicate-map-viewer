import { readPosition } from "../../parsers/game-edit.js";
import { SEVERITY_INFO } from "../../parsers/game-findings.js";
import { UNITS_PER_LEVEL, UNITS_PER_TILE } from "../../parsers/game-layout.js";
import { entityOffset, isUsed } from "../../parsers/game-links.js";
import {
  TYPE_GO_TO_PLACE,
  checkAddObjective,
  checkMoveObjective,
  checkRetarget,
  listObjectiveTypes,
  listObjectiveWarnings,
  objectiveRule,
  objectiveTargetKind,
  parseObjectives,
} from "../../parsers/game-objectives.js";
import { NO_SELECTION_REASON } from "../hints.js";
import {
  OBJECTIVE_PICK_HINT,
  OBJECTIVE_PLACE_HINT,
  OBJECTIVE_REMOVE_HINT,
  OBJECTIVE_TYPE_HINT,
  objectiveAddHint,
  objectiveMoveDownHint,
  objectiveMoveUpHint,
  objectiveRetargetHint,
  objectiveUseSelectedHint,
} from "../hints/objectives.js";
import {
  EDIT_OBJECTIVE_ADD,
  EDIT_OBJECTIVE_MOVE,
  EDIT_OBJECTIVE_POSITION,
  EDIT_OBJECTIVE_REMOVE,
  EDIT_OBJECTIVE_TARGET,
  EDIT_OBJECTIVE_TYPE,
} from "./objectives-edits.js";
import {
  CONTROL_BUTTON,
  CONTROL_SELECT,
  CONTROL_TEXT,
  MENU_VALUE,
  createControl,
  createItem,
  createSection,
  toSentence,
} from "./panel-control.js";

/*
  What the Objectives panel shows, as plain data: one item for each objective with its type, its target, the rule
  that completes it, the warnings of the game code and the controls of its edits. The overlay has a ring on each
  target and on the place of an objective of type 16.
*/
const OBJECTIVE_COLOR = Object.freeze([1, 0.2, 0.2]);
const NO_OBJECTIVE_NOTE = "This level has no objective.";
const NO_TARGET = "no target";
const NO_POSITION = "no position";
const NO_HANDLER = "no handler in the game code";
const ADD_MENU_TEXT = "Add an objective...";
const UP = -1;
const DOWN = 1;

const toTile = ({ tileI, tileJ, tileK }) => [Math.floor(tileI / UNITS_PER_TILE), Math.floor(tileJ / UNITS_PER_TILE), Math.floor(tileK / UNITS_PER_LEVEL)];

const describePlace = (position) => {
  const [x, z, level] = toTile(position);

  return `tile ${x}, ${z}, level ${level}`;
};

const hasPlace = ({ type }) => type === TYPE_GO_TO_PLACE;

const describeTarget = (objective) => {
  if (hasPlace(objective)) {
    return objective.position === null ? NO_POSITION : describePlace(objective.position);
  }

  return objective.target === null ? NO_TARGET : `${objective.target.kind} ${objective.target.index}`;
};

const targetOf = (objective) => {
  if (hasPlace(objective)) {
    return objective.position === null ? null : { position: objective.position };
  }

  return objective.target === null ? null : { ref: objective.target };
};

const TYPE_OPTIONS = Object.freeze(listObjectiveTypes().map(({ type, name }) => Object.freeze({ value: type, text: `${type}: ${name}` })));

// A stored type that the game does not handle stays in the list, so that the selector shows it
const listTypeOptions = (type) =>
  TYPE_OPTIONS.some(({ value }) => value === type) ? [...TYPE_OPTIONS] : [{ value: type, text: `${type}: ${NO_HANDLER}` }, ...TYPE_OPTIONS];

const idOf = (index, name) => `objective-${index}-${name}`;

const typeControl = ({ index, type }) =>
  createControl({
    id: idOf(index, "type"),
    kind: CONTROL_SELECT,
    label: "Type",
    hint: OBJECTIVE_TYPE_HINT,
    value: type,
    options: listTypeOptions(type),
    edit: { type: EDIT_OBJECTIVE_TYPE, index },
    valueName: "objectiveType",
  });

const button = (index, name, label, hint, reason, edit, picks = false) =>
  createControl({ id: idOf(index, name), kind: CONTROL_BUTTON, label, hint, reason, edit, picks });

const targetControl = (level, { index }, selection) => {
  const reason = selection === null ? NO_SELECTION_REASON : checkRetarget(level, index, selection);

  return button(index, "target", "Set target", objectiveRetargetHint(reason), reason, { type: EDIT_OBJECTIVE_TARGET, index });
};

const placeControls = ({ index, position }, selection) => {
  const reason = selection === null ? NO_SELECTION_REASON : null;
  const edit = { type: EDIT_OBJECTIVE_POSITION, index };

  return [
    createControl({
      id: idOf(index, "place"),
      kind: CONTROL_TEXT,
      label: "Tile",
      hint: OBJECTIVE_PLACE_HINT,
      value: position === null ? "" : toTile(position).join(", "),
      edit,
      valueName: "text",
    }),
    button(index, "use-selected", "Use selected", objectiveUseSelectedHint(reason), reason, { ...edit, fromSelection: true }),
    button(index, "pick", "Click the map", OBJECTIVE_PICK_HINT, null, edit, true),
  ];
};

const orderControls = (level, { index }) => {
  const [upReason, downReason] = [UP, DOWN].map((delta) => checkMoveObjective(level, index, delta));

  return [
    button(index, "up", "Up", objectiveMoveUpHint(upReason), upReason, { type: EDIT_OBJECTIVE_MOVE, index, delta: UP }),
    button(index, "down", "Down", objectiveMoveDownHint(downReason), downReason, { type: EDIT_OBJECTIVE_MOVE, index, delta: DOWN }),
    button(index, "remove", "Remove", OBJECTIVE_REMOVE_HINT, null, { type: EDIT_OBJECTIVE_REMOVE, index }),
  ];
};

// A type with no handler keeps the button when it has a target, so that the target can change
const namesEntity = ({ type, target }) => objectiveTargetKind(type) !== null || (target !== null && !hasPlace({ type }));

const listControls = (level, objective, selection) => [
  typeControl(objective),
  ...(namesEntity(objective) ? [targetControl(level, objective, selection)] : []),
  ...(hasPlace(objective) ? placeControls(objective, selection) : []),
  ...orderControls(level, objective),
];

const describeObjective = (level, objective, selection, warnings) => {
  const own = warnings.filter(({ index }) => index === objective.index);

  return createItem({
    text: `${objective.index + 1}. type ${objective.type}, ${objective.name}: ${describeTarget(objective)}`,
    target: targetOf(objective),
    notes: [objectiveRule(objective.type), ...own.filter(({ severity }) => severity === SEVERITY_INFO).map(({ text }) => toSentence(text))],
    warnings: own.filter(({ severity }) => severity !== SEVERITY_INFO).map(({ text }) => toSentence(text)),
    controls: listControls(level, objective, selection),
  });
};

const addControl = (level) => {
  const reason = checkAddObjective(level, TYPE_GO_TO_PLACE);

  return createControl({
    id: "objective-add",
    kind: CONTROL_SELECT,
    label: "Add",
    hint: objectiveAddHint(reason),
    reason,
    value: MENU_VALUE,
    options: [{ value: MENU_VALUE, text: ADD_MENU_TEXT }, ...TYPE_OPTIONS],
    edit: { type: EDIT_OBJECTIVE_ADD },
    valueName: "objectiveType",
  });
};

/*
  The Objectives panel: { notes, warnings, sections } (see the panel data in panels.js). context is
  { selection, map, animation, tileTypes, loaded }: only the selection is read.
*/
export const describeObjectivesPanel = (level, { selection }) => {
  const objectives = parseObjectives(level);
  const warnings = listObjectiveWarnings(level);

  return {
    notes: objectives.length === 0 ? [NO_OBJECTIVE_NOTE] : [],
    warnings: warnings.filter(({ index }) => index === null).map(({ text }) => toSentence(text)),
    sections: [
      createSection({
        items: objectives.map((objective) => describeObjective(level, objective, selection, warnings)),
        controls: [addControl(level)],
      }),
    ],
  };
};

const ringPosition = (level, objective) => {
  if (hasPlace(objective)) {
    return objective.position;
  }

  const isShown = objective.target !== null && isUsed(level, entityOffset(objective.target));

  return isShown ? readPosition(level, entityOffset(objective.target)) : null;
};

/*
  The overlay of the objectives: a red ring on the target of each objective and on the place of an objective of
  type 16. The place also has a marker that the Entities tool can drag.
*/
export const describeObjectivesOverlay = (level) => {
  const shown = parseObjectives(level)
    .map((objective) => ({ objective, position: ringPosition(level, objective) }))
    .filter(({ position }) => position !== null);

  return {
    lines: [],
    markers: shown
      .filter(({ objective }) => hasPlace(objective))
      .map(({ objective, position }) => ({
        position,
        color: [...OBJECTIVE_COLOR],
        isOnTop: true,
        edit: { type: EDIT_OBJECTIVE_POSITION, index: objective.index },
      })),
    rings: shown.map(({ position }) => ({ position, color: [...OBJECTIVE_COLOR] })),
  };
};
