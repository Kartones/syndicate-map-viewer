import {
  FIRST_ENTITY_COLUMN,
  FIRST_ENTITY_ROW,
  KIND_PEDESTRIAN,
  LAST_ENTITY_COLUMN,
  LAST_ENTITY_ROW,
  NO_LINK,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TILE_K_OFFSET,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
} from "./game-layout.js";
import {
  REASON_BROKEN_INVENTORY,
  checkSlotRef,
  countListLinksTo,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  isInTable,
  isUsed,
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

/*
  The checks and the writes that keep the entity lists of the tiles correct when an entity changes its tile. The
  edits of parsers/game-edit.js and parsers/game-occupants.js use them.
*/
export const REASON_UNUSED = "the slot is not in use";
const REASON_NOT_IN_LIST = "it is not in the entity list of its tile";
const REASON_BROKEN_LIST = "the entity list of its tile has broken links";
const REASON_BROKEN_TARGET = "the entity list of the target tile has broken links";
const REASON_TWO_LISTS = "it is also in the entity list of another tile";
export const REASON_OUTSIDE = "the position is outside the map";
export const REASON_BORDER = `the game moves an entity outside the columns ${FIRST_ENTITY_COLUMN} to ${LAST_ENTITY_COLUMN} and the rows ${FIRST_ENTITY_ROW} to ${LAST_ENTITY_ROW} to the other side of the map`;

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
  Returns the reason why the links of the entity in the list of its tile are not correct, or null when they are
*/
export const checkListed = (bytes, ref) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  const offset = entityOffset(ref);

  return isUsed(bytes, offset) ? checkOwnList(bytes, offset) ?? checkOtherLists(bytes, offset) : REASON_UNUSED;
};

/*
  An entity that leaves its list changes the previous link of the entity after it. When a second list holds that
  entity too, the change is wrong for that list and the editor cannot put the first entity back.
*/
const checkNextEntity = (bytes, offset) => {
  const next = readNext(bytes, offset);
  const isShared = next !== NO_LINK && countListLinksTo(bytes, next) !== 1;

  return isShared ? `${describeEntityAt(next)}, the next entity of its tile, is also in the entity list of another tile` : null;
};

/*
  Returns the reason why the editor cannot take the entity out of the list of its tile, or null when it can
*/
export const checkEntity = (bytes, ref) => checkListed(bytes, ref) ?? checkNextEntity(bytes, entityOffset(ref));

const isWholeUpTo = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

/*
  The largest positions that the level file can hold: a table of 128 x 128 tiles and an altitude of 2 bytes. An edit
  uses it, and the editor checks the size of the loaded map itself with the check of that edit.
*/
export const FILE_MAP_SIZE = Object.freeze({ xSize: 128, ySize: 511, zSize: 128 });

/*
  True for an altitude from 0 to the top of the highest of the levels, with that top included: an entity can stand on
  the highest tile
*/
export const isAltitude = (tileK, levels) => isWholeUpTo(tileK, levels * UNITS_PER_LEVEL);

/*
  True for a position { tileI, tileJ, tileK } in entity units inside a map of { xSize, ySize, zSize } tiles
*/
export const isInsideMap = (position, { xSize, ySize, zSize }) =>
  isWholeUpTo(position?.tileI, xSize * UNITS_PER_TILE - 1) &&
  isWholeUpTo(position?.tileJ, zSize * UNITS_PER_TILE - 1) &&
  isAltitude(position?.tileK, ySize);

export const isSameTile = (a, b) => a.column === b.column && a.row === b.row;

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

/*
  True for a tile of the border columns and rows of the map, where the game does not keep an entity
*/
export const isBorderTile = ({ column, row }) =>
  column < FIRST_ENTITY_COLUMN || column > LAST_ENTITY_COLUMN || row < FIRST_ENTITY_ROW || row > LAST_ENTITY_ROW;

export const checkBorder = ({ tileI, tileJ }) => (isBorderTile(tileOf(tileI, tileJ)) ? REASON_BORDER : null);

// A move inside the tile of the entity does not change a list. An entity that is on the border already can move there.
export const checkMoveTarget = (bytes, offset, position) => {
  const staysOnTile = isSameTile(tileOf(position.tileI, position.tileJ), tileOfEntity(bytes, offset));

  return staysOnTile ? null : checkBorder(position) ?? checkTargetTile(bytes, position);
};

export const readPosition = (bytes, offset) => ({
  tileI: readUint16(bytes, offset + TILE_I_OFFSET),
  tileJ: readUint16(bytes, offset + TILE_J_OFFSET),
  tileK: readUint16(bytes, offset + TILE_K_OFFSET),
});

export const isSamePosition = (bytes, offset, { tileI, tileJ, tileK }) => {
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
export const checkCarriedWeapons = (bytes, ref) => {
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

/*
  Puts the entities at the offsets at the position. bytes is a copy that the caller owns. When the tile changes,
  each entity leaves its list and becomes the first entity of the list of the new tile, in the order of the
  offsets: so the last offset is the first entity of that list.
*/
export const relocate = (bytes, offsets, position) => {
  const staysOnTile = offsets.every((offset) => isSameTile(tileOf(position.tileI, position.tileJ), tileOfEntity(bytes, offset)));

  if (staysOnTile) {
    offsets.forEach((offset) => writePosition(bytes, offset, position));

    return;
  }

  offsets.forEach((offset) => unlink(bytes, offset));
  offsets.forEach((offset) => writePosition(bytes, offset, position));
  offsets.forEach((offset) => linkAsFirst(bytes, offset));
};
