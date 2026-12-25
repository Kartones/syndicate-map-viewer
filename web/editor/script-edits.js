import { KIND_PEDESTRIAN, KIND_VEHICLE, UNITS_PER_LEVEL } from "../../parsers/game-layout.js";
import {
  addStep,
  checkAddStep,
  checkCreateScript,
  checkDeleteScript,
  checkMoveStep,
  checkRemoveStep,
  checkStepCount,
  checkStepPosition,
  checkStepTarget,
  checkStepType,
  createScript,
  deleteScript,
  moveStep,
  removeStep,
  setStepCount,
  setStepPosition,
  setStepTarget,
  setStepType,
} from "../../parsers/game-script-edit.js";
import { STEP_USE_VEHICLE, readStep } from "../../parsers/game-scripts.js";
import { parsePlaceText } from "./place-text.js";
import { planChange } from "./plan-change.js";

/*
  The edits of the script panel, by edit type: { verb, plan }. plan(level, args, context) returns { level, reason }:
  with a reason the level is the one that came in. context is { selection, map, animation, tileTypes }.
*/
export const EDIT_STEP_TYPE = "script-step-type";
export const EDIT_STEP_POSITION = "script-step-position";
export const EDIT_STEP_PLACE = "script-step-place";
export const EDIT_STEP_TARGET = "script-step-target";
export const EDIT_STEP_COUNT = "script-step-count";
export const EDIT_STEP_ADD = "script-step-add";
export const EDIT_STEP_REMOVE = "script-step-remove";
export const EDIT_STEP_MOVE = "script-step-move";
export const EDIT_CREATE = "script-create";
export const EDIT_DELETE = "script-delete";

const UNITS_PER_HALF_TILE_SHIFT = 7;
const REASON_PLACE_TEXT = "type two or three whole numbers: x, z, level";
const REASON_NO_PEDESTRIAN = "select a pedestrian first";

const toHalfTilePlace = ({ tileI, tileJ, tileK }) => ({
  x: tileI >> UNITS_PER_HALF_TILE_SHIFT,
  z: tileJ >> UNITS_PER_HALF_TILE_SHIFT,
  level: Math.floor(tileK / UNITS_PER_LEVEL),
});

const planPlace = (level, index, place, map) =>
  planChange(level, checkStepPosition(level, index, place, map), () => setStepPosition(level, index, place));

// The x and the z of the text are in half tiles. A text with no level keeps the level of the step.
const planTypedPlace = (level, { index, text }, { map }) => {
  const place = parsePlaceText(text);

  if (place === null) {
    return { level, reason: REASON_PLACE_TEXT };
  }

  return planPlace(level, index, { ...place, level: place.level ?? readStep(level, index).level }, map);
};

// A step of type 2 names a vehicle, and the other steps with a link name a pedestrian
const targetOf = (level, index, target) => ({
  kind: readStep(level, index).type === STEP_USE_VEHICLE ? KIND_VEHICLE : KIND_PEDESTRIAN,
  index: Number(target),
});

const planTarget = (level, { index, target }) => {
  const ref = targetOf(level, index, target);

  return planChange(level, checkStepTarget(level, index, ref), () => setStepTarget(level, index, ref));
};

const selectedPedestrian = ({ selection }) => (selection?.kind === KIND_PEDESTRIAN ? selection : null);

const planForPedestrian = (level, context, check, edit) => {
  const ref = selectedPedestrian(context);

  return ref === null ? { level, reason: REASON_NO_PEDESTRIAN } : planChange(level, check(ref), () => edit(ref));
};

export const SCRIPT_EDITS = Object.freeze({
  [EDIT_STEP_TYPE]: {
    verb: "change the type of the step",
    plan: (level, { index, stepType }) => planChange(level, checkStepType(level, index, Number(stepType)), () => setStepType(level, index, Number(stepType))),
  },
  [EDIT_STEP_POSITION]: {
    verb: "move the step there",
    plan: (level, { index, position }, { map }) => planPlace(level, index, toHalfTilePlace(position), map),
  },
  [EDIT_STEP_PLACE]: { verb: "move the step", plan: planTypedPlace },
  [EDIT_STEP_TARGET]: { verb: "set the target of the step", plan: planTarget },
  [EDIT_STEP_COUNT]: {
    verb: "set the count of the step",
    plan: (level, { index, count }) => planChange(level, checkStepCount(level, index, Number(count)), () => setStepCount(level, index, Number(count))),
  },
  [EDIT_STEP_ADD]: {
    verb: "add a step",
    plan: (level, { after, stepType }) => planChange(level, checkAddStep(level, after, Number(stepType)), () => addStep(level, after, Number(stepType)).bytes),
  },
  [EDIT_STEP_REMOVE]: {
    verb: "remove the step",
    plan: (level, { index }) => planChange(level, checkRemoveStep(level, index), () => removeStep(level, index)),
  },
  [EDIT_STEP_MOVE]: {
    verb: "move the step",
    plan: (level, { index, direction }) => planChange(level, checkMoveStep(level, index, direction), () => moveStep(level, index, direction)),
  },
  [EDIT_CREATE]: {
    verb: "create a script",
    plan: (level, { stepType }, context) =>
      planForPedestrian(level, context, (ref) => checkCreateScript(level, ref, Number(stepType)), (ref) => createScript(level, ref, Number(stepType)).bytes),
  },
  [EDIT_DELETE]: {
    verb: "delete the script",
    plan: (level, { endState }, context) =>
      planForPedestrian(level, context, (ref) => checkDeleteScript(level, ref, endState), (ref) => deleteScript(level, ref, endState)),
  },
});
