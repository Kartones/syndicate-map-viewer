import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import {
  ENTITY_ARRAYS,
  KIND_WEAPON,
  LINK_BASE,
  LINK_FIELDS,
  LINK_SIZE,
  NEXT_OFFSET,
  NO_LINK,
  OBJECTIVES,
  PEDESTRIAN_FIRST_WEAPON_OFFSET,
  PREV_OFFSET,
  SCENARIOS,
  SCENARIO_TYPES_WITHOUT_LINK,
  SCENARIO_TYPE_OFFSET,
  TABLE_OFFSET,
  TABLE_SIDE,
  TASKS,
  TASK_A_OFFSET,
  TASK_ENTITY_ORDERS,
  TASK_FLAGS_OFFSET,
  TASK_FREE_PLAYER,
  TASK_KIND_OFFSET,
  TASK_PLAYER_OFFSET,
  TASK_SECOND_KIND_OFFSET,
  TASK_UNUSED_FLAG,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TYPE_OFFSET,
  UNITS_PER_TILE_SHIFT,
  UNUSED_TYPE,
  WEAPON_NEXT_OFFSET,
  WEAPON_OWNER_OFFSET,
  WEAPON_PREVIOUS_OFFSET,
  arrayOfKind,
} from "./game-layout.js";

/*
  The links between the entities of a GAMExx.DAT file (see game-layout.js).
  The table has one link for each tile: the first entity of the list of that tile.
  An entity starts with the link to the next entity of its tile and the link to the previous one.
*/
// The offsets of the link fields of each kind
export const LINK_FIELD_OFFSETS = Object.freeze(
  Object.fromEntries(Object.entries(LINK_FIELDS).map(([kind, fields]) => [kind, fields.map(([fieldOffset]) => fieldOffset)]))
);

export const VIOLATION_BAD_LINK = "bad-link";
export const VIOLATION_HEAD_PREV = "head-prev";
export const VIOLATION_BROKEN_PREV = "broken-prev";
export const VIOLATION_WRONG_TILE = "wrong-tile";
export const VIOLATION_UNUSED_IN_LIST = "unused-in-list";
export const VIOLATION_LOOP = "loop";
export const VIOLATION_IN_TWO_LISTS = "in-two-lists";
export const VIOLATION_UNREACHABLE = "unreachable";

export const readUint16 = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8);

export const writeUint16 = (bytes, offset, value) => {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = value >> 8;
};

// The file offset that a link field names, or 0
export const readLink = (bytes, offset) => {
  const link = readUint16(bytes, offset);

  return link === NO_LINK ? NO_LINK : link + LINK_BASE;
};

export const writeLink = (bytes, offset, targetOffset) =>
  writeUint16(bytes, offset, targetOffset === NO_LINK ? NO_LINK : targetOffset - LINK_BASE);

export const entitySize = (kind) => arrayOfKind(kind).entrySize;

export const REASON_NOT_A_SLOT = "it is not a slot of the level file";

const isSlotRef = (ref) => {
  const count = arrayOfKind(ref?.kind)?.count ?? 0;

  return Number.isInteger(ref?.index) && ref.index >= 0 && ref.index < count;
};

/*
  Returns the reason why ref is not { kind, index } of a slot of the four arrays, or null when it is. Each check of an
  edit starts with it: an index after the last slot gives an offset in the next array.
*/
export const checkSlotRef = (ref) => (isSlotRef(ref) ? null : REASON_NOT_A_SLOT);

export const entityOffset = (ref) => {
  assert(isSlotRef(ref), `${ref?.kind} ${ref?.index}: ${REASON_NOT_A_SLOT}`);

  const array = arrayOfKind(ref.kind);

  return array.offset + ref.index * array.entrySize;
};

const isSlotOf = (array, offset) =>
  offset >= array.offset &&
  offset < array.offset + array.count * array.entrySize &&
  (offset - array.offset) % array.entrySize === 0;

/*
  Returns { kind, index } for the file offset of the start of a slot, or null
*/
export const entityRefAt = (offset) => {
  const array = ENTITY_ARRAYS.find((candidate) => isSlotOf(candidate, offset));

  return array === undefined ? null : { kind: array.kind, index: (offset - array.offset) / array.entrySize };
};

export const isUsed = (bytes, offset) => bytes[offset + TYPE_OFFSET] !== UNUSED_TYPE;

export const readNext = (bytes, offset) => readLink(bytes, offset + NEXT_OFFSET);

export const readPrev = (bytes, offset) => readLink(bytes, offset + PREV_OFFSET);

export const writeNext = (bytes, offset, targetOffset) => writeLink(bytes, offset + NEXT_OFFSET, targetOffset);

export const writePrev = (bytes, offset, targetOffset) => writeLink(bytes, offset + PREV_OFFSET, targetOffset);

export const tableEntryOffset = (column, row) => TABLE_OFFSET + (row * TABLE_SIDE + column) * LINK_SIZE;

export const tileOf = (tileI, tileJ) => ({ column: tileI >> UNITS_PER_TILE_SHIFT, row: tileJ >> UNITS_PER_TILE_SHIFT });

export const isInTable = ({ column, row }) => column < TABLE_SIDE && row < TABLE_SIDE;

/*
  The tile of the coordinates of an entity, { column, row }. It can be outside the table of 128 x 128 tiles.
*/
export const tileOfEntity = (bytes, offset) =>
  tileOf(readUint16(bytes, offset + TILE_I_OFFSET), readUint16(bytes, offset + TILE_J_OFFSET));

const isSameTile = (a, b) => a.column === b.column && a.row === b.row;

const listRefs = ({ kind, count }) => Array.from({ length: count }, (_, index) => ({ kind, index }));

/*
  The number of slots in use and of all the slots of the array of a kind: { used, total }
*/
export const countSlots = (bytes, kind) => {
  assertGameBytes(bytes);

  const array = arrayOfKind(kind);
  const used = listRefs(array).filter((ref) => isUsed(bytes, entityOffset(ref))).length;

  return { used, total: array.count };
};

const isAllZero = (bytes, offset, size) => bytes.subarray(offset, offset + size).every((byte) => byte === 0);

/*
  The lowest slot of a kind that is free, as { kind, index }, or null. A free slot is all 0, like each slot that is
  not in use in the game files. The used slots of the game files have holes, so a hole is a normal place for an entity.
  Some game files have a stale table entry that names a slot that is all 0: an entity in that slot would be in the
  list of that tile too. In others a script step names such a slot: an entity in it would be the target of that step.
  So a slot that something names is not free. firstIndex is the first slot of the search.
*/
export const findFreeSlot = (bytes, kind, firstIndex = 0) => {
  assertGameBytes(bytes);

  const array = arrayOfKind(kind);
  const isFree = (ref) => isAllZero(bytes, entityOffset(ref), array.entrySize) && !isNamed(bytes, entityOffset(ref));

  return listRefs(array).slice(firstIndex).find(isFree) ?? null;
};

/*
  Walks the list of a tile. Calls visit(offset, previousOffset) for each entity, and stops at a link that does not
  name a slot, or at an entity that the walk already saw. Returns { type, offset } for that stop, or null.
*/
const walkList = (bytes, column, row, visit) => {
  const seen = new Set();
  let linkOffset = tableEntryOffset(column, row);
  let previous = NO_LINK;
  let current = readLink(bytes, linkOffset);

  while (current !== NO_LINK) {
    if (entityRefAt(current) === null) {
      return { type: VIOLATION_BAD_LINK, offset: linkOffset };
    }

    if (seen.has(current)) {
      return { type: VIOLATION_LOOP, offset: previous };
    }

    seen.add(current);
    visit(current, previous);
    previous = current;
    linkOffset = current + NEXT_OFFSET;
    current = readNext(bytes, current);
  }

  return null;
};

const checkListEntity = (bytes, tile, offset, previous) => {
  const found = [];

  if (readPrev(bytes, offset) !== previous) {
    found.push(previous === NO_LINK ? VIOLATION_HEAD_PREV : VIOLATION_BROKEN_PREV);
  }

  if (!isSameTile(tileOfEntity(bytes, offset), tile)) {
    found.push(VIOLATION_WRONG_TILE);
  }

  if (!isUsed(bytes, offset)) {
    found.push(VIOLATION_UNUSED_IN_LIST);
  }

  return found.map((type) => ({ type, offset }));
};

const checkList = (bytes, tile, reached) => {
  const violations = [];

  const stop = walkList(bytes, tile.column, tile.row, (offset, previous) => {
    violations.push(...checkListEntity(bytes, tile, offset, previous));

    if (reached.has(offset)) {
      violations.push({ type: VIOLATION_IN_TWO_LISTS, offset });
    }

    reached.add(offset);
  });

  return stop === null ? violations : [...violations, stop];
};

// The file offset of each slot of the four arrays, and each tile of the table
const SLOT_OFFSETS = Object.freeze(
  ENTITY_ARRAYS.flatMap((array) => Array.from({ length: array.count }, (_, index) => array.offset + index * array.entrySize))
);
const TILES = Object.freeze(
  Array.from({ length: TABLE_SIDE * TABLE_SIDE }, (_, cell) =>
    Object.freeze({ column: cell % TABLE_SIDE, row: Math.floor(cell / TABLE_SIDE) })
  )
);

/*
  Returns the places where the lists of the tiles do not follow the rules, as { type, offset }:
  - bad-link: a table entry or a next link (offset is the place of the link) does not name a slot. The list ends there.
  - head-prev: the first entity of a list has a previous link.
  - broken-prev: the previous link of an entity does not name the entity before it.
  - wrong-tile: the entity is in the list of a tile that is not the tile of its coordinates.
  - unused-in-list: a slot with type 0 is in a list.
  - loop: the next link of the entity goes back into its list.
  - in-two-lists: a second list holds the entity.
  - unreachable: no list holds a used entity.
  The original game files have some of these. The editor must not add one.
*/
export const validateLevelLinks = (bytes) => {
  assertGameBytes(bytes);

  const reached = new Set();
  const inLists = TILES.flatMap((tile) => checkList(bytes, tile, reached));
  const unreachable = SLOT_OFFSETS
    .filter((offset) => isUsed(bytes, offset) && !reached.has(offset))
    .map((offset) => ({ type: VIOLATION_UNREACHABLE, offset }));

  return [...inLists, ...unreachable];
};

/*
  The number of table entries and next links of the file that name the entity. It is 1 for an entity in one list.
*/
export const countListLinksTo = (bytes, targetOffset) => {
  const fromTable = TILES.filter(({ column, row }) => readLink(bytes, tableEntryOffset(column, row)) === targetOffset);
  const fromEntities = SLOT_OFFSETS.filter((offset) => readNext(bytes, offset) === targetOffset);

  return fromTable.length + fromEntities.length;
};

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const listUsedRefs = (bytes) =>
  ENTITY_ARRAYS.flatMap((array) =>
    Array.from({ length: array.count }, (_, index) => ({ kind: array.kind, index })).filter((ref) =>
      isUsed(bytes, entityOffset(ref))
    )
  );

/*
  The links of an entity to other entities, without the list links of its tile: [{ name, target }] with file offsets
*/
export const readEntityLinks = (bytes, ref) => {
  assertGameBytes(bytes);

  const offset = entityOffset(ref);

  return LINK_FIELDS[ref.kind]
    .map(([fieldOffset, name]) => ({ name, target: readLink(bytes, offset + fieldOffset) }))
    .filter(({ target }) => target !== NO_LINK);
};

const findEntityReferences = (bytes, targetOffset) =>
  listUsedRefs(bytes).flatMap((ref) =>
    readEntityLinks(bytes, ref)
      .filter(({ target }) => target === targetOffset)
      .map(({ name }) => `${describeRef(ref)} (${name})`)
  );

const hasLinkField = () => true;

const findRecordReferences = (bytes, { offset, count, entrySize, linkOffset }, name, targetOffset, hasLink = hasLinkField) =>
  Array.from({ length: count }, (_, index) => index)
    .filter((index) => readLink(bytes, offset + index * entrySize + linkOffset) === targetOffset && hasLink(offset + index * entrySize))
    .map((index) => `${name} ${index}`);

/*
  The entries whose type names no entity are not in the search. The entries with a type that the game code does not
  handle are in it, because what their bytes mean is not known.
*/
const findScenarioReferences = (bytes, targetOffset) =>
  findRecordReferences(bytes, SCENARIOS, "scenario", targetOffset, (offset) => !SCENARIO_TYPES_WITHOUT_LINK.includes(bytes[offset + SCENARIO_TYPE_OFFSET]));

const DEFAULT_TASK = 0;

const taskOffset = (index) => TASKS.offset + index * TASKS.entrySize;

/*
  True for a task record that the game never reads as an order: it has the flag 64 or the player 0. Record 0 is the
  default order, so it is never free.
*/
export const isFreeTask = (bytes, index) => {
  const offset = taskOffset(index);
  const isSkipped = (bytes[offset + TASK_FLAGS_OFFSET] & TASK_UNUSED_FLAG) !== 0 || bytes[offset + TASK_PLAYER_OFFSET] === TASK_FREE_PLAYER;

  return index !== DEFAULT_TASK && isSkipped;
};

const namesEntity = (kind, secondKind) =>
  TASK_ENTITY_ORDERS.some(([orderKind, orderSecond]) => orderKind === kind && (orderSecond === null || orderSecond === secondKind));

/*
  The file offset that the order of a task record names in its first number, or 0: for an order of a kind that
  names an entity, in a record that is not free
*/
export const readTaskTarget = (bytes, index) => {
  const offset = taskOffset(index);
  const isEntityOrder = namesEntity(bytes[offset + TASK_KIND_OFFSET], bytes[offset + TASK_SECOND_KIND_OFFSET]);

  return isEntityOrder && !isFreeTask(bytes, index) ? readLink(bytes, offset + TASK_A_OFFSET) : NO_LINK;
};

const findTaskReferences = (bytes, targetOffset) =>
  Array.from({ length: TASKS.count }, (_, index) => index)
    .filter((index) => readTaskTarget(bytes, index) === targetOffset)
    .map((index) => `task record ${index}`);

/*
  Returns a description of each known link field of the file that names the entity at targetOffset:
  the link fields of the used entities, the scenario entries, the objectives and the task records
*/
export const findReferences = (bytes, targetOffset) => {
  assertGameBytes(bytes);

  return [
    ...findEntityReferences(bytes, targetOffset),
    ...findScenarioReferences(bytes, targetOffset),
    ...findRecordReferences(bytes, OBJECTIVES, "objective", targetOffset),
    ...findTaskReferences(bytes, targetOffset),
  ];
};

const isNamed = (bytes, offset) => countListLinksTo(bytes, offset) > 0 || findReferences(bytes, offset).length > 0;

export const REASON_BROKEN_INVENTORY = "the list of its weapons has broken links";

const isInventoryMember = (bytes, offset, ownerOffset, previous) =>
  entityRefAt(offset)?.kind === KIND_WEAPON &&
  isUsed(bytes, offset) &&
  readLink(bytes, offset + WEAPON_OWNER_OFFSET) === ownerOffset &&
  readLink(bytes, offset + WEAPON_PREVIOUS_OFFSET) === previous;

/*
  The weapons that the pedestrian at ownerOffset carries: { weapons, isSound } with the file offsets in list order.
  The pedestrian names its first weapon. Each weapon names the next one, its owner, and the weapon before it, where
  the first weapon names the owner. isSound is false when a link of the list breaks these rules: the list ends there.
  Each of the 1897 lists of the game files, with 2110 weapons, is sound.
*/
export const readInventory = (bytes, ownerOffset) => {
  assertGameBytes(bytes);

  const weapons = [];
  let previous = ownerOffset;
  let current = readLink(bytes, ownerOffset + PEDESTRIAN_FIRST_WEAPON_OFFSET);

  while (current !== NO_LINK && isInventoryMember(bytes, current, ownerOffset, previous) && !weapons.includes(current)) {
    weapons.push(current);
    previous = current;
    current = readLink(bytes, current + WEAPON_NEXT_OFFSET);
  }

  return { weapons, isSound: current === NO_LINK };
};

export const describeEntityAt = (offset) => {
  const ref = entityRefAt(offset);

  return ref === null ? `offset ${offset}` : describeRef(ref);
};
