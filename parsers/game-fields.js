import { assert } from "../utils/assert.js";
import { MAX_ORIENTATION, planPedestrianPicture } from "./direction.js";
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
  describeEntityAt,
  entityOffset,
  isUsed,
  readEntityLinks,
  readInventory,
  readUint16,
  writeUint16,
} from "./game-links.js";

/*
  The fields of an entity that the editor shows, and the two that it changes: the direction and the health.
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

const checkHealth = ({ kind }, value) => {
  const { min, max } = HEALTH_RANGES[kind];

  return isWholeBetween(value, min, max)
    ? null
    : `the ${healthName(kind)} of ${withArticle(kind)} must be a whole number from ${min} to ${max}`;
};

// The carried weapons have the orientation of their owner, so a turn of a pedestrian writes them too
const checkDirection = (bytes, ref, value) => {
  if (!isWholeBetween(value, 0, MAX_ORIENTATION)) {
    return REASON_DIRECTION;
  }

  const isBroken = ref.kind === KIND_PEDESTRIAN && !readInventory(bytes, entityOffset(ref)).isSound;

  return isBroken ? REASON_BROKEN_INVENTORY : null;
};

const FIELD_CHECKS = Object.freeze({
  [FIELD_DIRECTION]: checkDirection,
  [FIELD_HEALTH]: (bytes, ref, value) => checkHealth(ref, value),
});

/*
  Returns the reason why the field of the entity cannot get the value, or null when it can
*/
export const checkEntityField = (bytes, ref, field, value) => {
  if (!isUsed(bytes, entityOffset(ref))) {
    return REASON_UNUSED;
  }

  return field in FIELD_CHECKS ? FIELD_CHECKS[field](bytes, ref, value) : REASON_UNKNOWN_FIELD;
};

const readPedestrianPicture = (bytes, offset) => ({
  ...readPicture(bytes, offset),
  orientation: readUint16(bytes, offset + ORIENTATION_OFFSET),
});

/*
  True when a turn of the entity also changes its picture: a pedestrian that follows the rule of direction.js
*/
export const turnsWithPicture = (bytes, ref, animation) =>
  ref.kind === KIND_PEDESTRIAN && planPedestrianPicture(readPedestrianPicture(bytes, entityOffset(ref)), 0, animation) !== null;

const writePicture = (bytes, offset, picture) => {
  if (picture === null) {
    return;
  }

  writeUint16(bytes, offset + CURRENT_ANIM_OFFSET, picture.currentAnim);
  writeUint16(bytes, offset + CURRENT_FRAME_OFFSET, picture.currentFrame);
};

const turnPedestrian = (bytes, offset, value, animation) => {
  writePicture(bytes, offset, planPedestrianPicture(readPedestrianPicture(bytes, offset), value, animation));
  readInventory(bytes, offset).weapons.forEach((weapon) => writeUint16(bytes, weapon + ORIENTATION_OFFSET, value));
};

const writeDirection = (bytes, ref, value, animation) => {
  const offset = entityOffset(ref);

  if (ref.kind === KIND_PEDESTRIAN) {
    turnPedestrian(bytes, offset, value, animation);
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
  The direction writes the orientation. For a pedestrian that follows the rule of direction.js it also writes the
  current animation and the current frame, so that the picture turns, and it writes the orientation of each weapon
  that the pedestrian carries. animation is { anims, frames } of parsers/ani-parser.js, or null: then only the
  orientation changes.
*/
export const setEntityField = (bytes, ref, field, value, animation = null) => {
  const reason = checkEntityField(bytes, ref, field, value);

  assert(reason === null, `Cannot change ${ref.kind} ${ref.index}: ${reason}`);

  const changed = bytes.slice();

  FIELD_WRITERS[field](changed, ref, value, animation);

  return isSameBytes(changed, bytes) ? bytes : changed;
};
