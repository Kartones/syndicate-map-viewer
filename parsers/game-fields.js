import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import { MAX_ORIENTATION, planEntityPicture, ruleAnimation } from "./direction.js";
import {
  BASE_ANIM_OFFSET,
  CURRENT_ANIM_OFFSET,
  CURRENT_FRAME_OFFSET,
  HEALTH_OFFSET,
  KIND_OBJECT,
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  KIND_WEAPON,
  ORIENTATION_OFFSET,
  PEDESTRIAN_GROUP_OFFSET,
  PEDESTRIAN_FLAGS_10_OFFSET,
  PEDESTRIAN_FLAGS_11_OFFSET,
  SUBTYPE_OFFSET,
  TYPE_OFFSET,
} from "./game-layout.js";
import {
  REASON_BROKEN_INVENTORY,
  checkSlotRef,
  describeEntityAt,
  entityOffset,
  isUsed,
  readEntityLinks,
  readInventory,
  readUint16,
  writeUint16,
} from "./game-links.js";
import { TURN_NO_DIRECTION, TURN_TIMER, TURN_UNKNOWN, objectTurnKind } from "./game-objects.js";
import { findTrainReason } from "./game-trains.js";
import { VEHICLE_ORIENTATIONS, vehicleStartHealth } from "./game-vehicles.js";

/*
  The fields of an entity that the editor shows, and the two that it changes: the direction and the health.
  A turn follows the code of the game (see doc/level-file-research.md): a vehicle has 4 directions and its
  animation comes from its subtype, an object has the rule of its subtype, and a weapon has no direction.
*/
export const FIELD_DIRECTION = "direction";
export const FIELD_HEALTH = "health";

/*
  The smallest and the largest health of each kind in the 60 level files. For a weapon the field is its ammunition.
  The editor accepts no value outside the range, because no game file shows that the game accepts one.
*/
export const HEALTH_RANGES = Object.freeze({
  [KIND_PEDESTRIAN]: Object.freeze({ min: -13, max: 20 }),
  [KIND_VEHICLE]: Object.freeze({ min: -1, max: 600 }),
  [KIND_OBJECT]: Object.freeze({ min: -2, max: 100 }),
  [KIND_WEAPON]: Object.freeze({ min: 0, max: 9999 }),
});

const REASON_UNUSED = "the slot is not in use";
const REASON_UNKNOWN_FIELD = "the editor cannot change this field";
const REASON_DIRECTION = `the direction must be a whole number from 0 to ${MAX_ORIENTATION}`;
const REASON_VEHICLE_DIRECTION = `the direction of a vehicle must be ${VEHICLE_ORIENTATIONS.slice(0, -1).map(({ value }) => value).join(", ")} or ${VEHICLE_ORIENTATIONS.at(-1).value}`;
const REASON_WEAPON_DIRECTION = "the game sets the picture of a weapon on the ground from its subtype, so it has no direction";
const REASON_NO_TABLES = "the animation tables are not loaded";
const SIGN_SHIFT = 16;
const UINT16_MASK = 0xffff;

const toInt16 = (value) => (value << SIGN_SHIFT) >> SIGN_SHIFT;

const isWholeBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

export const healthName = (kind) => (kind === KIND_WEAPON ? "ammunition" : "health");

const withArticle = (kind) => (kind === KIND_OBJECT ? `an ${kind}` : `a ${kind}`);

const readPicture = (bytes, offset) => ({
  baseAnim: readUint16(bytes, offset + BASE_ANIM_OFFSET),
  currentAnim: readUint16(bytes, offset + CURRENT_ANIM_OFFSET),
  currentFrame: readUint16(bytes, offset + CURRENT_FRAME_OFFSET),
});

const readPedestrianFields = (bytes, offset) => ({
  group: bytes[offset + PEDESTRIAN_GROUP_OFFSET],
  flags10: bytes[offset + PEDESTRIAN_FLAGS_10_OFFSET],
  flags11: bytes[offset + PEDESTRIAN_FLAGS_11_OFFSET],
});

/*
  The fields of the entity ref = { kind, index }. Only a pedestrian has a group and the flags of its bytes 10 and 11.
  links names the entity of each known link field that is not 0, for example { name: "vehicle", target: "vehicle 0" }.
*/
export const readEntityFields = (bytes, ref) => {
  assertGameBytes(bytes);

  const offset = entityOffset(ref);

  return {
    type: bytes[offset + TYPE_OFFSET],
    subtype: bytes[offset + SUBTYPE_OFFSET],
    ...(ref.kind === KIND_PEDESTRIAN ? readPedestrianFields(bytes, offset) : {}),
    ...readPicture(bytes, offset),
    direction: readUint16(bytes, offset + ORIENTATION_OFFSET),
    health: toInt16(readUint16(bytes, offset + HEALTH_OFFSET)),
    links: readEntityLinks(bytes, ref).map(({ name, target }) => ({ name, target: describeEntityAt(target) })),
  };
};

const checkHealthRange = (kind, value) => {
  const { min, max } = HEALTH_RANGES[kind];

  return isWholeBetween(value, min, max)
    ? null
    : `the ${healthName(kind)} of ${withArticle(kind)} must be a whole number from ${min} to ${max}`;
};

/*
  The health that the game writes to the entity when the level starts, or null: a vehicle in a normal state gets
  the health of its subtype
*/
export const readStartHealth = (bytes, ref) =>
  ref.kind === KIND_VEHICLE ? vehicleStartHealth(bytes[entityOffset(ref) + SUBTYPE_OFFSET]) : null;

const checkHealth = (bytes, ref, value) => {
  const startHealth = readStartHealth(bytes, ref);

  return startHealth === null
    ? checkHealthRange(ref.kind, value)
    : `the game sets the health of this vehicle to ${startHealth} from its subtype when the level starts`;
};

const readTurnedEntity = (bytes, { kind, index }) => {
  const offset = entityOffset({ kind, index });

  return {
    kind,
    subtype: bytes[offset + SUBTYPE_OFFSET],
    ...readPicture(bytes, offset),
    orientation: readUint16(bytes, offset + ORIENTATION_OFFSET),
  };
};

const checkOrientationRange = (value) => (isWholeBetween(value, 0, MAX_ORIENTATION) ? null : REASON_DIRECTION);

// The carried weapons have the orientation of their owner, so a turn of a pedestrian writes them too
const checkPedestrianDirection = (bytes, ref, value) =>
  checkOrientationRange(value) ?? (readInventory(bytes, entityOffset(ref)).isSound ? null : REASON_BROKEN_INVENTORY);

// The picture of a vehicle and of an object follows the direction, so the editor must know the new picture
const checkRulePicture = (bytes, ref, value, animation) => {
  const entity = readTurnedEntity(bytes, ref);
  const ruleAnim = ruleAnimation(entity, value);

  if (ruleAnim === null) {
    return `no picture rule is known for the ${ref.kind} subtype ${entity.subtype}`;
  }

  if (animation === null) {
    return REASON_NO_TABLES;
  }

  return planEntityPicture(entity, value, animation) === null ? `the animation ${ruleAnim} is not in the animation tables` : null;
};

const isVehicleOrientation = (value) => VEHICLE_ORIENTATIONS.some((orientation) => orientation.value === value);

const checkVehicleDirection = (bytes, ref, value, animation) =>
  findTrainReason(bytes, ref) ??
  (isVehicleOrientation(value) ? null : REASON_VEHICLE_DIRECTION) ??
  checkRulePicture(bytes, ref, value, animation);

const OBJECT_TURN_REASONS = Object.freeze({
  [TURN_TIMER]: () => "the direction byte of a traffic light is a timer, not a direction",
  [TURN_NO_DIRECTION]: () => "the game code gives this object one picture for each direction",
  [TURN_UNKNOWN]: (subtype) => `no picture rule is known for the object subtype ${subtype}`,
});

const checkObjectKind = (subtype) => OBJECT_TURN_REASONS[objectTurnKind(subtype)]?.(subtype) ?? null;

const checkObjectDirection = (bytes, ref, value, animation) =>
  checkObjectKind(bytes[entityOffset(ref) + SUBTYPE_OFFSET]) ?? checkOrientationRange(value) ?? checkRulePicture(bytes, ref, value, animation);

const DIRECTION_CHECKS = Object.freeze({
  [KIND_PEDESTRIAN]: checkPedestrianDirection,
  [KIND_VEHICLE]: checkVehicleDirection,
  [KIND_OBJECT]: checkObjectDirection,
  [KIND_WEAPON]: () => REASON_WEAPON_DIRECTION,
});

const FIELD_CHECKS = Object.freeze({
  [FIELD_DIRECTION]: (bytes, ref, value, animation) => DIRECTION_CHECKS[ref.kind](bytes, ref, value, animation),
  [FIELD_HEALTH]: checkHealth,
});

/*
  Returns the reason why the field of the entity cannot get the value, or null when it can. animation is the
  animation tables { anims, frames } of parsers/ani-parser.js, or null: a vehicle and an object need them to turn.
*/
export const checkEntityField = (bytes, ref, field, value, animation = null) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  if (!isUsed(bytes, entityOffset(ref))) {
    return REASON_UNUSED;
  }

  return field in FIELD_CHECKS ? FIELD_CHECKS[field](bytes, ref, value, animation) : REASON_UNKNOWN_FIELD;
};

// A direction that each kind accepts when the entity can turn
const PROBE_ORIENTATION = 0;

/*
  What a turn does to the entity: { reason, turnsPicture }. reason tells why the entity cannot turn, or is null.
  turnsPicture is true when a turn also changes the picture.
*/
export const describeTurn = (bytes, ref, animation) => {
  const reason = checkEntityField(bytes, ref, FIELD_DIRECTION, PROBE_ORIENTATION, animation);
  const turnsPicture = reason === null && planEntityPicture(readTurnedEntity(bytes, ref), PROBE_ORIENTATION, animation) !== null;

  return { reason, turnsPicture };
};

const writePicture = (bytes, offset, picture) => {
  if (picture === null) {
    return;
  }

  writeUint16(bytes, offset + CURRENT_ANIM_OFFSET, picture.currentAnim);
  writeUint16(bytes, offset + CURRENT_FRAME_OFFSET, picture.currentFrame);
};

const writeDirection = (bytes, ref, value, animation) => {
  const offset = entityOffset(ref);

  writePicture(bytes, offset, planEntityPicture(readTurnedEntity(bytes, ref), value, animation));

  if (ref.kind === KIND_PEDESTRIAN) {
    readInventory(bytes, offset).weapons.forEach((weapon) => writeUint16(bytes, weapon + ORIENTATION_OFFSET, value));
  }

  writeUint16(bytes, offset + ORIENTATION_OFFSET, value);
};

const FIELD_WRITERS = Object.freeze({
  [FIELD_DIRECTION]: writeDirection,
  [FIELD_HEALTH]: (bytes, ref, value) => writeUint16(bytes, entityOffset(ref) + HEALTH_OFFSET, value & UINT16_MASK),
});

const isSameBytes = (a, b) => a.every((byte, position) => byte === b[position]);

/*
  Returns new level bytes with the value in the field of the entity, or the bytes that came in when nothing changes.
  The change must pass checkEntityField.
  The direction writes the orientation. For an entity with a picture rule of direction.js it also writes the
  current animation and the current frame, so that the picture turns. For a pedestrian it writes the orientation of
  each weapon that the pedestrian carries. animation is { anims, frames } of parsers/ani-parser.js, or null: then
  only the orientation of a pedestrian changes.
*/
export const setEntityField = (bytes, ref, field, value, animation = null) => {
  const reason = checkEntityField(bytes, ref, field, value, animation);

  assert(reason === null, `Cannot change ${ref?.kind} ${ref?.index}: ${reason}`);

  const changed = bytes.slice();

  FIELD_WRITERS[field](changed, ref, value, animation);

  return isSameBytes(changed, bytes) ? bytes : changed;
};
