import { assert } from "../utils/assert.js";
import {
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  KIND_WEAPON,
  NO_LINK,
  OWNER_LINK,
  PASSENGER_LINK,
  PEDESTRIAN_SCRIPT_FIELDS,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  VEHICLE_LINK,
} from "./game-layout.js";
import {
  LINK_FIELD_OFFSETS,
  countSlots,
  describeEntityAt,
  entityOffset,
  entitySize,
  findFreeSlot,
  findReferences,
  readEntityLinks,
  readInventory,
  writeUint16,
} from "./game-links.js";
import {
  FILE_MAP_SIZE,
  REASON_BORDER,
  REASON_OUTSIDE,
  REASON_UNUSED,
  checkBorder,
  checkCarriedWeapons,
  checkEntity,
  checkListed,
  checkMoveTarget,
  checkTargetTile,
  isBorderTile,
  isInsideMap,
  isSamePosition,
  linkAsFirst,
  readPosition,
  relocate,
  unlink,
  writePosition,
} from "./game-lists.js";
import { checkOccupantsMove, followVehicle, listOccupantOffsets, readSeat } from "./game-occupants.js";
import { checkReleaseScript, releaseScript } from "./game-script-edit.js";
import { isStatusOfScript, writeDefaultStatus } from "./game-status.js";
import { findTrainReason } from "./game-trains.js";

export { REASON_BORDER, REASON_UNUSED, checkEntity, checkTargetTile, isBorderTile, linkAsFirst, readPosition, unlink, writePosition };

const REASON_CARRIED = "it is a carried weapon";

const findLinkTarget = (bytes, ref, linkName) =>
  readEntityLinks(bytes, ref).find(({ name }) => name === linkName)?.target ?? NO_LINK;

const VEHICLE_REFERENCE = /^pedestrian (\d+) \(vehicle\)$/;

const findPassenger = (bytes, ref) => {
  const passenger = findLinkTarget(bytes, ref, PASSENGER_LINK);

  if (passenger !== NO_LINK) {
    return describeEntityAt(passenger);
  }

  const reference = findReferences(bytes, entityOffset(ref)).find((text) => VEHICLE_REFERENCE.test(text));

  return reference === undefined ? null : `pedestrian ${VEHICLE_REFERENCE.exec(reference)[1]}`;
};

// A passenger names the pedestrian before it in the chain of its vehicle, so the chain gives the vehicle
const describeSeat = (bytes, ref) => {
  const vehicle = findLinkTarget(bytes, ref, VEHICLE_LINK);
  const seat = readSeat(bytes, ref);

  if (vehicle === NO_LINK) {
    return null;
  }

  return `it is inside ${seat?.vehicle ? `${seat.vehicle.kind} ${seat.vehicle.index}` : describeEntityAt(vehicle)}`;
};

/*
  A pedestrian inside a vehicle and the vehicle have the same position in the game files. So a pedestrian inside a
  vehicle does not move alone, and a vehicle moves with the pedestrians inside it.
*/
const checkVehicleRelation = (bytes, ref) => {
  if (ref.kind === KIND_PEDESTRIAN) {
    return describeSeat(bytes, ref);
  }

  return ref.kind === KIND_VEHICLE ? checkOccupantsMove(bytes, ref) : null;
};

// A copy has no link, so the editor does not copy a pedestrian inside a vehicle or a vehicle that carries one
const checkCloneRelation = (bytes, ref) => {
  if (ref.kind === KIND_PEDESTRIAN) {
    return describeSeat(bytes, ref);
  }

  const passenger = ref.kind === KIND_VEHICLE ? findPassenger(bytes, ref) : null;

  return passenger === null ? null : `it carries ${passenger}`;
};

// A carried weapon has the position of its owner, so it moves only with its owner and has no copy
const checkCarried = (bytes, ref) =>
  ref.kind === KIND_WEAPON && findLinkTarget(bytes, ref, OWNER_LINK) !== NO_LINK ? REASON_CARRIED : null;

/*
  Returns the reason why the entity cannot move to { tileI, tileJ, tileK }, or null when it can.
  mapSize is { xSize, ySize, zSize } of the map of the level.
*/
export const checkMove = (bytes, ref, position, mapSize) => {
  if (!isInsideMap(position, mapSize)) {
    return REASON_OUTSIDE;
  }

  return (
    checkEntity(bytes, ref) ??
    checkCarried(bytes, ref) ??
    checkVehicleRelation(bytes, ref) ??
    findTrainReason(bytes, ref) ??
    checkCarriedWeapons(bytes, ref) ??
    checkMoveTarget(bytes, entityOffset(ref), position)
  );
};

const checkReferences = (bytes, ref) => {
  const [reference] = findReferences(bytes, entityOffset(ref));

  if (reference !== undefined) {
    return `${reference} points to it`;
  }

  const [link] = readEntityLinks(bytes, ref);

  return link === undefined ? null : `it points to ${describeEntityAt(link.target)} (${link.name})`;
};

// A delete frees the entries of the script of a pedestrian, so the chain of the script must be correct
const checkScript = (bytes, ref) => {
  const reason = ref.kind === KIND_PEDESTRIAN ? checkReleaseScript(bytes, ref) : null;

  return reason === null ? null : `its script cannot be freed: ${reason}`;
};

/*
  Returns the reason why the entity cannot be deleted, or null when it can: no known link field of the file names
  it, and it names no other entity
*/
export const checkDelete = (bytes, ref) => checkEntity(bytes, ref) ?? checkReferences(bytes, ref) ?? checkScript(bytes, ref);

// The entity and what moves with it: the weapons that a pedestrian carries, and the pedestrians inside a vehicle
const listMovedOffsets = (bytes, ref) => {
  const offset = entityOffset(ref);

  if (ref.kind === KIND_VEHICLE) {
    return [offset, ...listOccupantOffsets(bytes, ref)];
  }

  return ref.kind === KIND_PEDESTRIAN ? [offset, ...readInventory(bytes, offset).weapons] : [offset];
};

/*
  Returns new level bytes with the entity ref = { kind, index } at the position { tileI, tileJ, tileK }.
  When the tile changes, the entity leaves the list of its tile and becomes the first entity of the list of the new tile.
  The weapons that a pedestrian carries move with it. The pedestrians inside a vehicle move with it, with their
  weapons, and each passenger gets the new x and y of the vehicle at +52 and +54. The move must pass checkMove.
*/
export const moveEntity = (bytes, ref, position) => {
  const reason = checkMove(bytes, ref, position, FILE_MAP_SIZE);

  assert(reason === null, `Cannot move ${ref?.kind} ${ref?.index}: ${reason}`);

  const offset = entityOffset(ref);

  if (isSamePosition(bytes, offset, position)) {
    return bytes;
  }

  const moved = bytes.slice();

  relocate(moved, listMovedOffsets(bytes, ref), position);

  if (ref.kind === KIND_VEHICLE) {
    followVehicle(moved, ref);
  }

  return moved;
};

/*
  Returns new level bytes without the entity: it leaves the list of its tile and its whole slot becomes 0,
  like each slot that is not in use in the game files. The entries of the script of a pedestrian become free.
  The delete must pass checkDelete.
*/
export const deleteEntity = (bytes, ref) => {
  const reason = checkDelete(bytes, ref);

  assert(reason === null, `Cannot delete ${ref?.kind} ${ref?.index}: ${reason}`);

  const offset = entityOffset(ref);
  const deleted = ref.kind === KIND_PEDESTRIAN ? releaseScript(bytes, ref).slice() : bytes.slice();

  unlink(deleted, offset);
  deleted.fill(0, offset, offset + entitySize(ref.kind));

  return deleted;
};

export const checkFreeSlot = (bytes, kind) => {
  const { used, total } = countSlots(bytes, kind);

  return findFreeSlot(bytes, kind) === null ? `no free ${kind} slot: ${used} of ${total} in use` : null;
};

/*
  The game deletes each of the 8 slots of the block of the human player that is not in the squad when a level
  starts. So a copy never goes to one of these slots, unless its source is in one of them.
*/
const firstCloneSlot = ({ kind, index }) => (kind === KIND_PEDESTRIAN && index >= PEDESTRIAN_SLOTS_PER_PLAYER ? PEDESTRIAN_SLOTS_PER_PLAYER : 0);

/*
  The slot that a copy of the entity gets, as { kind, index }, or null when no slot is free: the lowest free slot
  of its kind that is not a slot of the block of the human player, or the lowest free slot for a source of that block
*/
export const findCloneSlot = (bytes, ref) => findFreeSlot(bytes, ref.kind, firstCloneSlot(ref));

const checkCloneSlot = (bytes, ref) => {
  if (findCloneSlot(bytes, ref) !== null) {
    return null;
  }

  const { used, total } = countSlots(bytes, ref.kind);
  const lastPlayerSlot = PEDESTRIAN_SLOTS_PER_PLAYER - 1;

  return checkFreeSlot(bytes, ref.kind) ?? `no free ${ref.kind} slot after the slots 0 to ${lastPlayerSlot} of the human player: ${used} of ${total} in use`;
};

/*
  Returns the reason why the entity cannot be copied to { tileI, tileJ, tileK }, or null when it can.
  Other parts of the level can name the source: the copy starts with no link, so nothing names the copy.
*/
export const checkClone = (bytes, ref, position, mapSize) => {
  if (!isInsideMap(position, mapSize)) {
    return REASON_OUTSIDE;
  }

  return (
    checkListed(bytes, ref) ??
    checkCloneRelation(bytes, ref) ??
    checkCarried(bytes, ref) ??
    checkBorder(position) ??
    checkTargetTile(bytes, position) ??
    checkCloneSlot(bytes, ref)
  );
};

const listClearedFields = (kind) => [...LINK_FIELD_OFFSETS[kind], ...(kind === KIND_PEDESTRIAN ? PEDESTRIAN_SCRIPT_FIELDS : [])];

/*
  Returns { bytes, ref }: new level bytes with a copy of the entity at the position, and the slot of the copy.
  A slot has many bytes whose meaning is not known, so the copy keeps each byte of the source. Only these change:
  the position, the list links of the tile, and each field that names a different entity or a script, which gets 0
  like in a pedestrian of the game files that has no weapon, no vehicle and no script. A status that belongs to a
  script becomes the default status of the code of the game, in the status and in the next status.
  The copy goes to the slot of findCloneSlot and becomes the first entity of the list of its tile.
  The clone must pass checkClone.
*/
export const cloneEntity = (bytes, ref, position, mapSize) => {
  const reason = checkClone(bytes, ref, position, mapSize);

  assert(reason === null, `Cannot clone ${ref?.kind} ${ref?.index}: ${reason}`);

  const cloned = bytes.slice();
  const cloneRef = findCloneSlot(bytes, ref);
  const offset = entityOffset(cloneRef);

  cloned.copyWithin(offset, entityOffset(ref), entityOffset(ref) + entitySize(ref.kind));
  listClearedFields(ref.kind).forEach((field) => writeUint16(cloned, offset + field, NO_LINK));

  if (ref.kind === KIND_PEDESTRIAN && isStatusOfScript(bytes, entityOffset(ref))) {
    writeDefaultStatus(cloned, offset);
  }

  writePosition(cloned, offset, position);
  linkAsFirst(cloned, offset);

  return { bytes: cloned, ref: cloneRef };
};
