import { readPosition } from "../../parsers/game-edit.js";
import { UNITS_PER_LEVEL } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import {
  addObjective,
  checkAddObjective,
  checkMoveObjective,
  checkRemoveObjective,
  checkRetarget,
  checkSetObjectivePosition,
  checkSetObjectiveType,
  moveObjective,
  objectivePositionOfEntity,
  objectivePositionOfTile,
  parseObjectives,
  removeObjective,
  setObjectivePosition,
  setObjectiveTarget,
  setObjectiveType,
} from "../../parsers/game-objectives.js";
import { NO_SELECTION_REASON } from "../hints.js";
import { REASON_TILE_TEXT, parsePlaceText } from "./place-text.js";
import { planChange } from "./plan-change.js";

/*
  The edits of the Objectives panel (see parsers/game-objectives.js). Each plan returns { level, reason }: with a
  reason the level is the one that came in.
*/
export const EDIT_OBJECTIVE_ADD = "objective-add";
export const EDIT_OBJECTIVE_REMOVE = "objective-remove";
export const EDIT_OBJECTIVE_MOVE = "objective-move";
export const EDIT_OBJECTIVE_TYPE = "objective-type";
export const EDIT_OBJECTIVE_TARGET = "objective-target";
export const EDIT_OBJECTIVE_POSITION = "objective-position";

const NOT_A_NUMBER = "";
const GROUND_LEVEL = 0;

// The value of a selector can be a text
const toType = (value) => (value === NOT_A_NUMBER ? NaN : Number(value));

const planAdd = (level, { objectiveType }) => {
  const type = toType(objectiveType);

  return planChange(level, checkAddObjective(level, type), () => addObjective(level, type));
};

const planRemove = (level, { index }) => planChange(level, checkRemoveObjective(level, index), () => removeObjective(level, index));

const planMove = (level, { index, delta }) => planChange(level, checkMoveObjective(level, index, delta), () => moveObjective(level, index, delta));

const planType = (level, { index, objectiveType }) => {
  const type = toType(objectiveType);

  return planChange(level, checkSetObjectiveType(level, index, type), () => setObjectiveType(level, index, type));
};

const planTarget = (level, { index }, { selection }) => {
  const reason = selection === null ? NO_SELECTION_REASON : checkRetarget(level, index, selection);

  return planChange(level, reason, () => setObjectiveTarget(level, index, selection));
};

const levelOfObjective = (level, index) => {
  const position = parseObjectives(level)[index]?.position ?? null;

  return position === null ? GROUND_LEVEL : Math.floor(position.tileK / UNITS_PER_LEVEL);
};

/*
  The tile that a text names, as { x, z, level }, or null: a column and a row, and a level or the level of the
  place that the objective has now
*/
const parseTile = (level, index, text) => {
  const place = parsePlaceText(text);

  return place === null ? null : { ...place, level: place.level ?? levelOfObjective(level, index) };
};

/*
  The new place of the objective: { position } in entity units, or { reason }. It comes from a point of the map
  (position), from a typed tile (text) or from the selected entity (fromSelection).
*/
const resolvePlace = (level, { index, position, text, fromSelection = false }, selection) => {
  if (fromSelection) {
    return selection === null
      ? { reason: NO_SELECTION_REASON }
      : { position: objectivePositionOfEntity(readPosition(level, entityOffset(selection))) };
  }

  if (position !== undefined) {
    return { position: objectivePositionOfEntity(position) };
  }

  const tile = parseTile(level, index, text);

  return tile === null ? { reason: REASON_TILE_TEXT } : { position: objectivePositionOfTile(tile) };
};

const planPosition = (level, args, { selection, map }) => {
  const { position, reason = null } = resolvePlace(level, args, selection);

  if (reason !== null) {
    return { level, reason };
  }

  return planChange(level, checkSetObjectivePosition(level, args.index, position, map), () => setObjectivePosition(level, args.index, position));
};

const edit = (verb, planEdit) => Object.freeze({ verb, plan: planEdit });

/*
  objective-add { objectiveType }, objective-remove { index }, objective-move { index, delta },
  objective-type { index, objectiveType }, objective-target { index } with the selected entity,
  objective-position { index, position | text | fromSelection }
*/
export const OBJECTIVES_EDITS = Object.freeze({
  [EDIT_OBJECTIVE_ADD]: edit("add an objective", planAdd),
  [EDIT_OBJECTIVE_REMOVE]: edit("remove the objective", planRemove),
  [EDIT_OBJECTIVE_MOVE]: edit("move the objective", planMove),
  [EDIT_OBJECTIVE_TYPE]: edit("change the type of the objective", planType),
  [EDIT_OBJECTIVE_TARGET]: edit("set the target of the objective", planTarget),
  [EDIT_OBJECTIVE_POSITION]: edit("set the place of the objective", planPosition),
});
