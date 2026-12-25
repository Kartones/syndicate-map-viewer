import { KIND_OBJECT, KIND_PEDESTRIAN, KIND_VEHICLE } from "./game-layout.js";
import { OBJECT_ORIENTATIONS, objectAnimation } from "./game-objects.js";
import { VEHICLE_ORIENTATIONS, vehicleAnimation } from "./game-vehicles.js";

/*
  The direction of an entity and its picture.
  The orientation field uses 0 to 255 for a full turn. The game has 8 drawn directions of 32 each, and a direction
  is centred on a multiple of 32: direction 0 is 240 to 15, direction 1 is 16 to 47.
  In the 60 level files, 7977 of the 8311 pedestrians follow this rule:
    current animation = base animation + state + direction, with the state 0, 8, 24 or 64
  and the current frame is a frame of the current animation. The other 334 are 325 pedestrians with health -1 and
  9 with an orientation above 255. A vehicle and an object have a rule from the code of the game (game-vehicles.js
  and game-objects.js): the game computes their animation in each turn.
  animation is { anims, frames } of parsers/ani-parser.js: the first frame of each animation and the frames.
*/
export const DIRECTION_COUNT = 8;
export const DIRECTION_STEP = 32;
export const MAX_ORIENTATION = 255;

const HALF_STEP = DIRECTION_STEP / 2;
const DIRECTION_SHIFT = 5;
const DIRECTION_MASK = DIRECTION_COUNT - 1;
const PEDESTRIAN_STATES = Object.freeze([0, 8, 24, 64]);

export const directionIndex = (orientation) => ((orientation + HALF_STEP) >> DIRECTION_SHIFT) & DIRECTION_MASK;

// The frames of an animation, from its first frame until a frame comes again
const listAnimationFrames = ({ anims, frames }, animIndex) => {
  const cycle = [];
  let frame = anims[animIndex];

  while (frame !== undefined && frames[frame] !== undefined && !cycle.includes(frame)) {
    cycle.push(frame);
    frame = frames[frame].next;
  }

  return cycle;
};

const followsRule = ({ baseAnim, currentAnim, orientation }) => {
  const direction = directionIndex(orientation);

  return orientation <= MAX_ORIENTATION && PEDESTRIAN_STATES.includes(currentAnim - baseAnim - direction);
};

/*
  The animation and the frame of a pedestrian for a new orientation: { currentAnim, currentFrame }, or null when
  the pedestrian does not follow the rule. The frame keeps its step inside the animation.
  pedestrian is { baseAnim, currentAnim, currentFrame, orientation }.
*/
export const planPedestrianPicture = (pedestrian, orientation, animation) => {
  if (animation === null || !followsRule(pedestrian)) {
    return null;
  }

  const currentAnim = pedestrian.currentAnim - directionIndex(pedestrian.orientation) + directionIndex(orientation);
  const step = listAnimationFrames(animation, pedestrian.currentAnim).indexOf(pedestrian.currentFrame);
  const frames = listAnimationFrames(animation, currentAnim);
  const hasSameSteps = frames.length === listAnimationFrames(animation, pedestrian.currentAnim).length;

  return step < 0 || !hasSameSteps ? null : { currentAnim, currentFrame: frames[step] };
};

const RULE_ANIMATIONS = Object.freeze({
  [KIND_VEHICLE]: vehicleAnimation,
  [KIND_OBJECT]: objectAnimation,
});

const hasAnimation = ({ anims, frames }, animIndex) => frames[anims[animIndex]] !== undefined;

/*
  The animation that the game computes for a vehicle or an object with the orientation, or null when the code of
  the game has no rule for its kind and subtype. entity is { kind, subtype, baseAnim }.
*/
export const ruleAnimation = ({ kind, subtype, baseAnim }, orientation) => RULE_ANIMATIONS[kind]?.(subtype, orientation, baseAnim) ?? null;

/*
  The animation and the frame of a vehicle or an object for a new orientation, by the rule of the game code. Like
  the game, a new animation starts at its first frame and the frame stays when the animation stays. null when the
  rule or the animation tables do not give the animation.
*/
const planRulePicture = (entity, orientation, animation) => {
  const { currentAnim, currentFrame } = entity;
  const ruleAnim = ruleAnimation(entity, orientation);

  if (ruleAnim === null || !hasAnimation(animation, ruleAnim)) {
    return null;
  }

  return { currentAnim: ruleAnim, currentFrame: ruleAnim === currentAnim ? currentFrame : animation.anims[ruleAnim] };
};

/*
  The animation and the frame of an entity for a new orientation: { currentAnim, currentFrame }, or null when no
  rule gives them. entity is { kind, subtype, baseAnim, currentAnim, currentFrame, orientation }.
*/
export const planEntityPicture = (entity, orientation, animation) => {
  if (animation === null) {
    return null;
  }

  if (entity.kind === KIND_PEDESTRIAN) {
    return planPedestrianPicture(entity, orientation, animation);
  }

  return entity.kind in RULE_ANIMATIONS ? planRulePicture(entity, orientation, animation) : null;
};

// The orientations that the editor offers for each kind
const TURN_ORIENTATIONS = Object.freeze({
  [KIND_PEDESTRIAN]: Array.from({ length: DIRECTION_COUNT }, (_, direction) => direction * DIRECTION_STEP),
  [KIND_VEHICLE]: VEHICLE_ORIENTATIONS.map(({ value }) => value),
  [KIND_OBJECT]: OBJECT_ORIENTATIONS,
});

/*
  The frames that a change of direction can give to an entity: one for each direction that has a plan, or none
*/
export const listDirectionFrames = (entity, animation) => {
  const frames = (TURN_ORIENTATIONS[entity.kind] ?? [])
    .map((orientation) => planEntityPicture(entity, orientation, animation))
    .filter((picture) => picture !== null)
    .map((picture) => picture.currentFrame);

  return [...new Set(frames)];
};
