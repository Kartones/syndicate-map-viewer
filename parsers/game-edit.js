import { assert } from "../utils/assert.js";
import {
  countListLinksTo,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  entitySize,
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
const VEHICLE_LINK = "vehicle";
const PASSENGER_LINK = "passenger";

const REASON_UNUSED = "the slot is not in use";
const REASON_NOT_IN_LIST = "it is not in the entity list of its tile";
const REASON_BROKEN_LIST = "the entity list of its tile has broken links";
const REASON_BROKEN_TARGET = "the entity list of the target tile has broken links";
const REASON_TWO_LISTS = "it is also in the entity list of another tile";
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

const checkTargetTile = (bytes, offset, { tileI, tileJ }) => {
  const tile = tileOf(tileI, tileJ);

  if (!isInTable(tile)) {
    return REASON_OUTSIDE;
  }

  const head = readLink(bytes, tableEntryOffset(tile.column, tile.row));

  if (isSameTile(tile, tileOfEntity(bytes, offset)) || head === NO_LINK) {
    return null;
  }

  // The entity goes before the first entity of the list, which gets a previous link: no other list can start there
  const isUsable = isListMember(bytes, head, NO_LINK) && countListLinksTo(bytes, head) === 1;

  return isUsable ? null : REASON_BROKEN_TARGET;
};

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
    checkTargetTile(bytes, entityOffset(ref), position)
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
