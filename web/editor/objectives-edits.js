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

/*
  The edits of the Objectives panel (see parsers/game-objectives.js). Each plan returns { level, reason }: with a
  reason the level is the one that came in.
*/
const REASON_NOT_A_TILE = "type a column, a row and a level, such as 71, 40, 2";
const TILE_SEPARATOR = /[\s,]+/;
const WHOLE_NUMBER = /^\d+$/;
const NOT_A_NUMBER = "";
const GROUND_LEVEL = 0;

const plan = (level, reason, edit) => ({ level: reason === null ? edit() : level, reason });

// The value of a selector can be a text
const toType = (value) => (value === NOT_A_NUMBER ? NaN : Number(value));

const planAdd = (level, { objectiveType }) => {
  const type = toType(objectiveType);

  return plan(level, checkAddObjective(level, type), () => addObjective(level, type));
};

const planRemove = (level, { index }) => plan(level, checkRemoveObjective(level, index), () => removeObjective(level, index));

const planMove = (level, { index, delta }) => plan(level, checkMoveObjective(level, index, delta), () => moveObjective(level, index, delta));

const planType = (level, { index, objectiveType }) => {
  const type = toType(objectiveType);

  return plan(level, checkSetObjectiveType(level, index, type), () => setObjectiveType(level, index, type));
};

const planTarget = (level, { index }, { selection }) => {
  const reason = selection === null ? NO_SELECTION_REASON : checkRetarget(level, index, selection);

  return plan(level, reason, () => setObjectiveTarget(level, index, selection));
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
  const parts = text.trim().split(TILE_SEPARATOR);
  const isTile = (parts.length === 2 || parts.length === 3) && parts.every((part) => WHOLE_NUMBER.test(part));

  if (!isTile) {
    return null;
  }

  const [x, z, tileLevel = levelOfObjective(level, index)] = parts.map(Number);

  return { x, z, level: tileLevel };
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

  const tile = parseTile(level, index, String(text));

  return tile === null ? { reason: REASON_NOT_A_TILE } : { position: objectivePositionOfTile(tile) };
};

const planPosition = (level, args, { selection, map }) => {
  const { position, reason = null } = resolvePlace(level, args, selection);

  if (reason !== null) {
    return { level, reason };
  }

  return plan(level, checkSetObjectivePosition(level, args.index, position, map), () => setObjectivePosition(level, args.index, position));
};

const edit = (verb, planEdit) => Object.freeze({ verb, plan: planEdit });

/*
  objective-add { objectiveType }, objective-remove { index }, objective-move { index, delta },
  objective-type { index, objectiveType }, objective-target { index } with the selected entity,
  objective-position { index, position | text | fromSelection }
*/
export const OBJECTIVES_EDITS = Object.freeze({
  "objective-add": edit("add an objective", planAdd),
  "objective-remove": edit("remove the objective", planRemove),
  "objective-move": edit("move the objective", planMove),
  "objective-type": edit("change the type of the objective", planType),
  "objective-target": edit("set the target of the objective", planTarget),
  "objective-position": edit("set the place of the objective", planPosition),
});
