/*
  The vehicles of a level file, from the code of the game (see doc/level-file-research.md): the families of
  subtypes, the health that the game sets when a level starts and the rule that gives the animation of a vehicle
  from its subtype and its orientation. The family names come from FreeSynd.
*/
const STATES_PER_FAMILY = 4;
const NORMAL_STATES = 2;
const STATE_BURNING = 2;

const DIRECTIONS_8 = Object.freeze({ half: 16, shift: 5, mask: 7 });
const DIRECTIONS_4 = Object.freeze({ half: 32, shift: 6, mask: 3 });
const DIRECTIONS_2 = Object.freeze({ half: 32, shift: 6, mask: 1 });

const directionIndex = (orientation, { half, shift, mask }) => ((orientation + half) >> shift) & mask;

/*
  How the animations of a family follow its first animation. normal is the direction rule of the two normal states,
  other is the rule of the burning state and of the wreck, laterStates is the place of the burning state and of the
  wreck after the first animation, and baseAnimFactor multiplies the base animation of the slot.
*/
const ROAD_LAYOUT = Object.freeze({ normal: DIRECTIONS_8, other: DIRECTIONS_4, laterStates: [8, 12], baseAnimFactor: 0 });
const TRAIN_HEAD_LAYOUT = Object.freeze({ normal: DIRECTIONS_4, other: DIRECTIONS_4, laterStates: [4, 8], baseAnimFactor: 0 });
const TRAIN_CAR_LAYOUT = Object.freeze({ normal: DIRECTIONS_2, other: DIRECTIONS_2, laterStates: [2, 4], baseAnimFactor: 6 });

const family = (firstSubtype, name, firstAnimation, health, layout = ROAD_LAYOUT) =>
  Object.freeze({ firstSubtype, name, firstAnimation, health, layout });

export const VEHICLE_FAMILIES = Object.freeze([
  family(1, "large armored vehicle", 400, 600),
  family(5, "train head", 416, 100, TRAIN_HEAD_LAYOUT),
  family(9, "train car", 428, 80, TRAIN_CAR_LAYOUT),
  family(13, "regular car", 446, 30),
  family(17, "fire engine", 518, 40),
  family(28, "small armored vehicle", 534, 10),
  family(36, "police car", 470, 120),
  family(40, "ambulance", 494, 115),
]);

const STATE_NAMES = Object.freeze(["normal, state 1 of 2", "normal, state 2 of 2", "burning", "wreck"]);
const ORIENTATION_STEP = 64;

/*
  The four orientations that the game gives to a vehicle in a normal state in each turn, and where each one points
*/
export const VEHICLE_ORIENTATIONS = Object.freeze([
  Object.freeze({ value: 0, toward: "larger rows" }),
  Object.freeze({ value: 64, toward: "larger columns" }),
  Object.freeze({ value: 128, toward: "smaller rows" }),
  Object.freeze({ value: 192, toward: "smaller columns" }),
]);

const findFamily = (subtype) =>
  VEHICLE_FAMILIES.find(({ firstSubtype }) => subtype >= firstSubtype && subtype < firstSubtype + STATES_PER_FAMILY) ?? null;

const stateOf = (subtype, { firstSubtype }) => subtype - firstSubtype;

const TRAIN_FAMILIES = Object.freeze([5, 9]);

/*
  True for a train head or a train car in a normal state: the game gives a floor to a tile of type 16 when such a
  vehicle is on the tile
*/
export const isTrainSubtype = (subtype) => {
  const found = findFamily(subtype);

  return found !== null && TRAIN_FAMILIES.includes(found.firstSubtype) && stateOf(subtype, found) < NORMAL_STATES;
};

export const vehicleFamilyName = (subtype) => findFamily(subtype)?.name ?? null;

/*
  The state of a vehicle from the place of its subtype in its family, or null for a subtype that is in no family
*/
export const describeVehicleState = (subtype) => {
  const found = findFamily(subtype);

  return found === null ? null : STATE_NAMES[stateOf(subtype, found)];
};

/*
  The health that the game writes when a level starts, or null: the game does not reset a vehicle that burns or a wreck
*/
export const vehicleStartHealth = (subtype) => {
  const found = findFamily(subtype);

  return found !== null && stateOf(subtype, found) < NORMAL_STATES ? found.health : null;
};

export const snapVehicleOrientation = (orientation) => directionIndex(orientation, DIRECTIONS_4) * ORIENTATION_STEP;

const animationOfState = (state, orientation, { normal, other, laterStates }) =>
  state < NORMAL_STATES ? directionIndex(orientation, normal) : laterStates[state - STATE_BURNING] + directionIndex(orientation, other);

/*
  The animation that the game computes for a vehicle in each turn, or null for a subtype that is in no family
*/
export const vehicleAnimation = (subtype, orientation, baseAnim) => {
  const found = findFamily(subtype);

  if (found === null) {
    return null;
  }

  const { firstAnimation, layout } = found;

  return firstAnimation + layout.baseAnimFactor * baseAnim + animationOfState(stateOf(subtype, found), orientation, layout);
};
