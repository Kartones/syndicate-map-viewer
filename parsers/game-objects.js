/*
  The objects of a level file, from the code of the game (see doc/level-file-research.md): the rule that gives the
  animation of an object from its subtype, its orientation and its base animation. The game has one handler for
  each subtype and computes the animation in each turn.
*/
export const TURN_TWO_PICTURES = "two-pictures";
export const TURN_TIMER = "timer";
export const TURN_NO_DIRECTION = "no-direction";
export const TURN_UNKNOWN = "unknown";

// One orientation for each of the two pictures of an object
export const OBJECT_ORIENTATIONS = Object.freeze([0, 64]);

const HALF_STEP = 32;
const STEP_SHIFT = 6;
const TREE_ANIMATIONS = Object.freeze([558, 227, 230, 233]);
const GATE_ORIENTATIONS = Object.freeze([0, 128]);

const pictureIndex = (orientation) => ((orientation + HALF_STEP) >> STEP_SHIFT) & 1;

const rule = (turn, animationOf) => Object.freeze({ turn, animationOf });

// A fixed first animation plus the index of the picture
const pair = (first) => rule(TURN_TWO_PICTURES, (orientation) => first + pictureIndex(orientation));

// The base animation of the slot plus a fixed number plus the index of the picture
const basePair = (extra) => rule(TURN_TWO_PICTURES, (orientation, baseAnim) => baseAnim + extra + pictureIndex(orientation));

const gate = (alongRows, other) =>
  rule(TURN_TWO_PICTURES, (orientation) => (GATE_ORIENTATIONS.includes(orientation) ? alongRows : other));

const fixed = (animation, turn = TURN_NO_DIRECTION) => rule(turn, () => animation);

const tree = (state) => rule(TURN_NO_DIRECTION, (orientation, baseAnim) => (baseAnim in TREE_ANIMATIONS ? TREE_ANIMATIONS[baseAnim] + state : null));

const OBJECT_RULES = Object.freeze({
  1: pair(618),
  2: pair(620),
  3: pair(622),
  5: fixed(1040, TURN_TIMER),
  6: fixed(1041, TURN_TIMER),
  7: fixed(1042, TURN_TIMER),
  8: fixed(1043, TURN_TIMER),
  10: basePair(0),
  12: basePair(0),
  13: basePair(2),
  14: basePair(4),
  15: basePair(6),
  18: pair(552),
  19: pair(550),
  20: pair(554),
  21: pair(556),
  22: tree(0),
  23: tree(1),
  24: tree(2),
  25: fixed(561),
  26: fixed(562),
  27: fixed(563),
  31: rule(TURN_NO_DIRECTION, (orientation, baseAnim) => baseAnim),
  32: pair(1959),
  33: pair(1961),
  34: pair(1963),
  35: pair(1965),
  36: pair(1967),
  37: pair(1959),
  38: gate(395, 392),
  39: gate(396, 393),
  40: gate(397, 394),
  41: gate(395, 392),
});

/*
  What a turn does to an object of the subtype: it selects one of two pictures, it changes a timer (a traffic
  light), it changes nothing that the picture rule reads, or no rule is known
*/
export const objectTurnKind = (subtype) => OBJECT_RULES[subtype]?.turn ?? TURN_UNKNOWN;

/*
  The animation that the game computes for an object in each turn, or null when no rule is known
*/
export const objectAnimation = (subtype, orientation, baseAnim) => OBJECT_RULES[subtype]?.animationOf(orientation, baseAnim) ?? null;
