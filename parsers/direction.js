import { KIND_PEDESTRIAN } from "./game-layout.js";

/*
  The direction of an entity and the picture of a pedestrian.
  The orientation field uses 0 to 255 for a full turn. The game has 8 drawn directions of 32 each, and a direction
  is centred on a multiple of 32: direction 0 is 240 to 15, direction 1 is 16 to 47.
  In the 60 level files, 7977 of the 8311 pedestrians follow this rule:
    current animation = base animation + state + direction, with the state 0, 8, 24 or 64
  and the current frame is a frame of the current animation. The other 334 are 325 pedestrians with health -1 and
  9 with an orientation above 255. No such rule holds for the vehicles and the objects.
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

/*
  The frames that a change of direction can give to an entity: one for each direction, or none
*/
export const listDirectionFrames = (entity, animation) => {
  if (entity.kind !== KIND_PEDESTRIAN) {
    return [];
  }

  return Array.from({ length: DIRECTION_COUNT }, (_, direction) =>
    planPedestrianPicture(entity, direction * DIRECTION_STEP, animation)
  )
    .filter((picture) => picture !== null)
    .map((picture) => picture.currentFrame);
};
