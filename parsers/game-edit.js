import { assert } from "../utils/assert.js";
import {
  LINK_FIELD_OFFSETS,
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

const NO_LINK = 0;
const TILE_I_OFFSET = 4;
const TILE_J_OFFSET = 6;
const TILE_K_OFFSET = 8;
const UNITS_PER_TILE = 256;
const UNITS_PER_LEVEL = 128;
const KIND_PEDESTRIAN = "pedestrian";
const KIND_VEHICLE = "vehicle";
const KIND_WEAPON = "weapon";
const OWNER_LINK = "owner";

/*
  Fields of a pedestrian that hold its script, from the libsyndicate documentation: the two scenario offsets (+38, +40)
  and two of the three "go to" fields (+46, +50). Each one is 0 in all the 5930 pedestrians of the game files that
  have no link and no scenario. The third "go to" field (+48) is not 0 in 600 of them, so a clone keeps its value.
*/
const PEDESTRIAN_SCRIPT_FIELDS = Object.freeze([38, 40, 46, 50]);
const VEHICLE_LINK = "vehicle";
const PASSENGER_LINK = "passenger";

const REASON_UNUSED = "the slot is not in use";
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

const checkEntity = (bytes, ref) => {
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
const checkTargetTile = (bytes, { tileI, tileJ }) => {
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

const unlink = (bytes, offset) => {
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

const linkAsFirst = (bytes, offset) => {
  const { column, row } = tileOfEntity(bytes, offset);
  const head = readLink(bytes, tableEntryOffset(column, row));

  writeNext(bytes, offset, head);
  writePrev(bytes, offset, NO_LINK);
  writeLink(bytes, tableEntryOffset(column, row), offset);

  if (head !== NO_LINK) {
    writePrev(bytes, head, offset);
  }
};

const writePosition = (bytes, offset, { tileI, tileJ, tileK }) => {
  writeUint16(bytes, offset + TILE_I_OFFSET, tileI);
  writeUint16(bytes, offset + TILE_J_OFFSET, tileJ);
  writeUint16(bytes, offset + TILE_K_OFFSET, tileK);
};

const isSamePosition = (bytes, offset, { tileI, tileJ, tileK }) =>
  readUint16(bytes, offset + TILE_I_OFFSET) === tileI &&
  readUint16(bytes, offset + TILE_J_OFFSET) === tileJ &&
  readUint16(bytes, offset + TILE_K_OFFSET) === tileK;

// The largest positions that the level file can hold: a table of 128 x 128 tiles and an altitude of 2 bytes.
// The editor checks the size of the loaded map itself, with checkMove.
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, ySize: 512, zSize: 128 });

/*
  Returns new level bytes with the entity ref = { kind, index } at the position { tileI, tileJ, tileK }.
  When the tile changes, the entity leaves the list of its tile and becomes the first entity of the list of the new tile.
  The move must pass checkMove.
*/
export const moveEntity = (bytes, ref, position) => {
  const offset = entityOffset(ref);
  const reason = checkMove(bytes, ref, position, FILE_MAP_SIZE);

  assert(reason === null, `Cannot move ${ref.kind} ${ref.index}: ${reason}`);

  if (isSamePosition(bytes, offset, position)) {
    return bytes;
  }

  const moved = bytes.slice();
  const staysOnTile = isSameTile(tileOf(position.tileI, position.tileJ), tileOfEntity(bytes, offset));

  if (staysOnTile) {
    writePosition(moved, offset, position);

    return moved;
  }

  unlink(moved, offset);
  writePosition(moved, offset, position);
  linkAsFirst(moved, offset);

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

const checkFreeSlot = (bytes, kind) => {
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
