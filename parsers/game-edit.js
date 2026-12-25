import { assert } from "../utils/assert.js";
import {
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  KIND_WEAPON,
  NO_LINK,
  OWNER_LINK,
  PASSENGER_LINK,
  PEDESTRIAN_SCRIPT_FIELDS,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TILE_K_OFFSET,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
  VEHICLE_LINK,
} from "./game-layout.js";
import {
  LINK_FIELD_OFFSETS,
  REASON_BROKEN_INVENTORY,
  countListLinksTo,
  countSlots,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  entitySize,
  findFreeSlot,
  findReferences,
  isInTable,
  isUsed,
  readEntityLinks,
  readInventory,
  readLink,
  readNext,
  readPrev,
  readUint16,
  tableEntryOffset,
  tileOf,
  tileOfEntity,
  writeLink,
  writeNext,
  writePrev,
  writeUint16,
} from "./game-links.js";

export const REASON_UNUSED = "the slot is not in use";
const REASON_NOT_IN_LIST = "it is not in the entity list of its tile";
const REASON_BROKEN_LIST = "the entity list of its tile has broken links";
const REASON_BROKEN_TARGET = "the entity list of the target tile has broken links";
const REASON_TWO_LISTS = "it is also in the entity list of another tile";
const REASON_CARRIED = "it is a carried weapon";
const REASON_OUTSIDE = "the position is outside the map";

const isListMember = (bytes, offset, previous) =>
  entityRefAt(offset) !== null && isUsed(bytes, offset) && readPrev(bytes, offset) === previous;

/*
  An entity can leave its list only when the list is correct from the table entry of its own tile up to the entity
  after it: the editor then knows each link that it must write
*/
const checkOwnList = (bytes, offset) => {
  const tile = tileOfEntity(bytes, offset);
  let previous = NO_LINK;
  let current = isInTable(tile) ? readLink(bytes, tableEntryOffset(tile.column, tile.row)) : NO_LINK;

  while (current !== NO_LINK && current !== offset) {
    if (!isListMember(bytes, current, previous)) {
      return REASON_BROKEN_LIST;
    }

    previous = current;
    current = readNext(bytes, current);
  }

  if (current === NO_LINK) {
    return REASON_NOT_IN_LIST;
  }

  const next = readNext(bytes, offset);
  const isCorrect = isListMember(bytes, offset, previous) && (next === NO_LINK || isListMember(bytes, next, offset));

  return isCorrect ? null : REASON_BROKEN_LIST;
};

// Some game files have a second, stale list that also holds an entity. A change of its links would change that list too.
const checkOtherLists = (bytes, offset) => (countListLinksTo(bytes, offset) === 1 ? null : REASON_TWO_LISTS);

/*
  Returns the reason why the editor cannot take the entity out of the list of its tile, or null when it can
*/
export const checkEntity = (bytes, ref) => {
  const offset = entityOffset(ref);

  if (!isUsed(bytes, offset)) {
    return REASON_UNUSED;
  }

  return checkOwnList(bytes, offset) ?? checkOtherLists(bytes, offset);
};

const isWhole = (value, limit) => Number.isInteger(value) && value >= 0 && value < limit;

const isInsideMap = ({ tileI, tileJ, tileK }, { xSize, ySize, zSize }) =>
  isWhole(tileI, xSize * UNITS_PER_TILE) && isWhole(tileJ, zSize * UNITS_PER_TILE) && isWhole(tileK, ySize * UNITS_PER_LEVEL);

const isSameTile = (a, b) => a.column === b.column && a.row === b.row;

/*
  An entity can become the first entity of the list of a tile when the list is empty or starts correctly
*/
export const checkTargetTile = (bytes, { tileI, tileJ }) => {
  const tile = tileOf(tileI, tileJ);

  if (!isInTable(tile)) {
    return REASON_OUTSIDE;
  }

  const head = readLink(bytes, tableEntryOffset(tile.column, tile.row));

  if (head === NO_LINK) {
    return null;
  }

  // The entity goes before the first entity of the list, which gets a previous link: no other list can start there
  const isUsable = isListMember(bytes, head, NO_LINK) && countListLinksTo(bytes, head) === 1;

  return isUsable ? null : REASON_BROKEN_TARGET;
};

// A move inside the tile of the entity does not change a list
const checkMoveTarget = (bytes, offset, position) =>
  isSameTile(tileOf(position.tileI, position.tileJ), tileOfEntity(bytes, offset)) ? null : checkTargetTile(bytes, position);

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

/*
  A pedestrian inside a vehicle and the vehicle have the same position in the game files. To move only one of them
  would break that.
*/
const checkVehicleRelation = (bytes, ref) => {
  if (ref.kind === KIND_PEDESTRIAN) {
    const vehicle = findLinkTarget(bytes, ref, VEHICLE_LINK);

    return vehicle === NO_LINK ? null : `it is inside ${describeEntityAt(vehicle)}`;
  }

  const passenger = ref.kind === KIND_VEHICLE ? findPassenger(bytes, ref) : null;

  return passenger === null ? null : `it carries ${passenger}`;
};

export const readPosition = (bytes, offset) => ({
  tileI: readUint16(bytes, offset + TILE_I_OFFSET),
  tileJ: readUint16(bytes, offset + TILE_J_OFFSET),
  tileK: readUint16(bytes, offset + TILE_K_OFFSET),
});

const isSamePosition = (bytes, offset, { tileI, tileJ, tileK }) => {
  const position = readPosition(bytes, offset);

  return position.tileI === tileI && position.tileJ === tileJ && position.tileK === tileK;
};

const checkCarriedWeapon = (bytes, weapon, ownerOffset) => {
  if (!isSamePosition(bytes, weapon, readPosition(bytes, ownerOffset))) {
    return `${describeEntityAt(weapon)} is not at its position`;
  }

  const reason = checkEntity(bytes, entityRefAt(weapon));

  return reason === null ? null : `${describeEntityAt(weapon)}: ${reason}`;
};

/*
  A carried weapon has the position of its owner and is in the list of that tile: this is true for 2107 of the 2110
  carried weapons of the game files. So the weapons of a pedestrian move with it, and each one must be able to.
*/
const checkCarriedWeapons = (bytes, ref) => {
  if (ref.kind !== KIND_PEDESTRIAN) {
    return null;
  }

  const offset = entityOffset(ref);
  const { weapons, isSound } = readInventory(bytes, offset);

  if (!isSound) {
    return REASON_BROKEN_INVENTORY;
  }

  return weapons.map((weapon) => checkCarriedWeapon(bytes, weapon, offset)).find((reason) => reason !== null) ?? null;
};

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
    checkVehicleRelation(bytes, ref) ??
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

/*
  Returns the reason why the entity cannot be deleted, or null when it can: no known link field of the file names
  it, and it names no other entity
*/
export const checkDelete = (bytes, ref) => checkEntity(bytes, ref) ?? checkReferences(bytes, ref);

// Takes the entity out of the list of its tile. bytes is a copy that the caller owns.
export const unlink = (bytes, offset) => {
  const { column, row } = tileOfEntity(bytes, offset);
  const previous = readPrev(bytes, offset);
  const next = readNext(bytes, offset);

  if (previous === NO_LINK) {
    writeLink(bytes, tableEntryOffset(column, row), next);
  } else {
    writeNext(bytes, previous, next);
  }

  if (next !== NO_LINK) {
    writePrev(bytes, next, previous);
  }
};

// Makes the entity the first one of the list of the tile of its coordinates. bytes is a copy that the caller owns.
export const linkAsFirst = (bytes, offset) => {
  const { column, row } = tileOfEntity(bytes, offset);
  const head = readLink(bytes, tableEntryOffset(column, row));

  writeNext(bytes, offset, head);
  writePrev(bytes, offset, NO_LINK);
  writeLink(bytes, tableEntryOffset(column, row), offset);

  if (head !== NO_LINK) {
    writePrev(bytes, head, offset);
  }
};

export const writePosition = (bytes, offset, { tileI, tileJ, tileK }) => {
  writeUint16(bytes, offset + TILE_I_OFFSET, tileI);
  writeUint16(bytes, offset + TILE_J_OFFSET, tileJ);
  writeUint16(bytes, offset + TILE_K_OFFSET, tileK);
};

// The entity and, for a pedestrian, the weapons that it carries: they move together
const listMovedOffsets = (bytes, ref) => {
  const offset = entityOffset(ref);

  return ref.kind === KIND_PEDESTRIAN ? [offset, ...readInventory(bytes, offset).weapons] : [offset];
};

// The largest positions that the level file can hold: a table of 128 x 128 tiles and an altitude of 2 bytes.
// The editor checks the size of the loaded map itself, with checkMove.
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, ySize: 512, zSize: 128 });

/*
  Returns new level bytes with the entity ref = { kind, index } at the position { tileI, tileJ, tileK }.
  When the tile changes, the entity leaves the list of its tile and becomes the first entity of the list of the new tile.
  The weapons that a pedestrian carries move with it. The move must pass checkMove.
*/
export const moveEntity = (bytes, ref, position) => {
  const offset = entityOffset(ref);
  const reason = checkMove(bytes, ref, position, FILE_MAP_SIZE);

  assert(reason === null, `Cannot move ${ref.kind} ${ref.index}: ${reason}`);

  if (isSamePosition(bytes, offset, position)) {
    return bytes;
  }

  const moved = bytes.slice();
  const offsets = listMovedOffsets(bytes, ref);
  const staysOnTile = isSameTile(tileOf(position.tileI, position.tileJ), tileOfEntity(bytes, offset));

  if (staysOnTile) {
    offsets.forEach((member) => writePosition(moved, member, position));

    return moved;
  }

  // The owner goes first into the new list and each weapon goes before it, like in the game files
  offsets.forEach((member) => unlink(moved, member));
  offsets.forEach((member) => writePosition(moved, member, position));
  offsets.forEach((member) => linkAsFirst(moved, member));

  return moved;
};

/*
  Returns new level bytes without the entity: it leaves the list of its tile and its whole slot becomes 0,
  like each slot that is not in use in the game files. The delete must pass checkDelete.
*/
export const deleteEntity = (bytes, ref) => {
  const offset = entityOffset(ref);
  const reason = checkDelete(bytes, ref);

  assert(reason === null, `Cannot delete ${ref.kind} ${ref.index}: ${reason}`);

  const deleted = bytes.slice();

  unlink(deleted, offset);
  deleted.fill(0, offset, offset + entitySize(ref.kind));

  return deleted;
};

const checkCarried = (bytes, ref) =>
  ref.kind === KIND_WEAPON && findLinkTarget(bytes, ref, OWNER_LINK) !== NO_LINK ? REASON_CARRIED : null;

export const checkFreeSlot = (bytes, kind) => {
  const { used, total } = countSlots(bytes, kind);

  return findFreeSlot(bytes, kind) === null ? `no free ${kind} slot: ${used} of ${total} in use` : null;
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
    checkEntity(bytes, ref) ??
    checkVehicleRelation(bytes, ref) ??
    checkCarried(bytes, ref) ??
    checkTargetTile(bytes, position) ??
    checkFreeSlot(bytes, ref.kind)
  );
};

const listClearedFields = (kind) => [...LINK_FIELD_OFFSETS[kind], ...(kind === KIND_PEDESTRIAN ? PEDESTRIAN_SCRIPT_FIELDS : [])];

/*
  Returns { bytes, ref }: new level bytes with a copy of the entity at the position, and the slot of the copy.
  A slot has many bytes whose meaning is not known, so the copy keeps each byte of the source. Only these change:
  the position, the list links of the tile, and each field that names a different entity or a script, which gets 0
  like in a pedestrian of the game files that has no weapon, no vehicle and no script.
  The copy goes to the lowest free slot of its kind and becomes the first entity of the list of its tile.
  The clone must pass checkClone.
*/
export const cloneEntity = (bytes, ref, position, mapSize) => {
  const reason = checkClone(bytes, ref, position, mapSize);

  assert(reason === null, `Cannot clone ${ref.kind} ${ref.index}: ${reason}`);

  const cloned = bytes.slice();
  const cloneRef = findFreeSlot(bytes, ref.kind);
  const offset = entityOffset(cloneRef);

  cloned.copyWithin(offset, entityOffset(ref), entityOffset(ref) + entitySize(ref.kind));
  listClearedFields(ref.kind).forEach((field) => writeUint16(cloned, offset + field, NO_LINK));
  writePosition(cloned, offset, position);
  linkAsFirst(cloned, offset);

  return { bytes: cloned, ref: cloneRef };
};
