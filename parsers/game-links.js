import { GAME_LAYOUT } from "./game-parser.js";

/*
  The links between the entities of a GAMExx.DAT file.
  A link is a number of 2 bytes: a file offset minus 32774, with 0 for "no link".
  The table at offset 6 has 128 x 128 links, one for each tile: the first entity of the list of that tile.
  An entity starts with the link to the next entity of its tile and the link to the previous one.
*/
const LINK_BASE = 32774;
const NO_LINK = 0;
const TABLE_OFFSET = 6;
const TABLE_SIDE = 128;
const LINK_SIZE = 2;
const UNITS_PER_TILE_SHIFT = 8;

const NEXT_OFFSET = 0;
const PREV_OFFSET = 2;
const TILE_I_OFFSET = 4;
const TILE_J_OFFSET = 6;
const TYPE_OFFSET = 24;
const UNUSED_TYPE = 0;

const SCENARIOS = Object.freeze({ offset: 97128, count: 2048, entrySize: 8, linkOffset: 2 });
const OBJECTIVES = Object.freeze({ offset: 113974, count: 10, entrySize: 14, linkOffset: 2 });

const ENTITY_ARRAYS = Object.freeze([
  Object.freeze({ kind: "pedestrian", ...GAME_LAYOUT.pedestrians }),
  Object.freeze({ kind: "vehicle", ...GAME_LAYOUT.vehicles }),
  Object.freeze({ kind: "object", ...GAME_LAYOUT.objects }),
  Object.freeze({ kind: "weapon", ...GAME_LAYOUT.weapons }),
]);

/*
  The fields of an entity that hold a link to a different entity, as [offset in the slot, name].
  The names come from the libsyndicate documentation. "link 34", "link 42" and "link 32" have no name there:
  in the game files they are 0 or the offset of a slot, so they are links too.
*/
const LINK_FIELDS = Object.freeze({
  pedestrian: [
    [22, "last enemy"],
    [32, "persuader"],
    [34, "link 34"],
    [36, "vehicle"],
    [42, "link 42"],
    [44, "target vehicle"],
    [58, "equipment"],
    [68, "current weapon"],
  ],
  vehicle: [[22, "last enemy"], [28, "passenger"], [32, "link 32"]],
  object: [[22, "link 22"]],
  weapon: [[22, "link 22"], [28, "next in inventory"], [30, "previous in inventory"], [32, "owner"]],
});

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

const arrayOfKind = (kind) => ENTITY_ARRAYS.find((array) => array.kind === kind);

export const entitySize = (kind) => arrayOfKind(kind).entrySize;

export const entityOffset = ({ kind, index }) => {
  const array = arrayOfKind(kind);

  return array.offset + index * array.entrySize;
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
  const array = arrayOfKind(kind);
  const used = listRefs(array).filter((ref) => isUsed(bytes, entityOffset(ref))).length;

  return { used, total: array.count };
};

const isAllZero = (bytes, offset, size) => bytes.subarray(offset, offset + size).every((byte) => byte === 0);

/*
  The lowest slot of a kind that is free, as { kind, index }, or null. A free slot is all 0, like each slot that is
  not in use in the game files. The used slots of the game files have holes, so a hole is a normal place for an entity.
  Some game files have a stale table entry that names a slot that is all 0: an entity in that slot would be in the
  list of that tile too, so such a slot is not free.
*/
export const findFreeSlot = (bytes, kind) => {
  const array = arrayOfKind(kind);
  const isFree = (ref) =>
    isAllZero(bytes, entityOffset(ref), array.entrySize) && countListLinksTo(bytes, entityOffset(ref)) === 0;

  return listRefs(array).find(isFree) ?? null;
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

/*
  The file offsets of the entities of a tile, in list order
*/
export const readEntityList = (bytes, column, row) => {
  const offsets = [];

  walkList(bytes, column, row, (offset) => offsets.push(offset));

  return offsets;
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
export const readEntityLinks = (bytes, ref) =>
  LINK_FIELDS[ref.kind]
    .map(([fieldOffset, name]) => ({ name, target: readLink(bytes, entityOffset(ref) + fieldOffset) }))
    .filter(({ target }) => target !== NO_LINK);

const findEntityReferences = (bytes, targetOffset) =>
  listUsedRefs(bytes).flatMap((ref) =>
    readEntityLinks(bytes, ref)
      .filter(({ target }) => target === targetOffset)
      .map(({ name }) => `${describeRef(ref)} (${name})`)
  );

const findRecordReferences = (bytes, { offset, count, entrySize, linkOffset }, name, targetOffset) =>
  Array.from({ length: count }, (_, index) => index)
    .filter((index) => readLink(bytes, offset + index * entrySize + linkOffset) === targetOffset)
    .map((index) => `${name} ${index}`);

/*
  Returns a description of each known link field of the file that names the entity at targetOffset:
  the link fields of the used entities, the scenario entries and the objectives
*/
export const findReferences = (bytes, targetOffset) => [
  ...findEntityReferences(bytes, targetOffset),
  ...findRecordReferences(bytes, SCENARIOS, "scenario", targetOffset),
  ...findRecordReferences(bytes, OBJECTIVES, "objective", targetOffset),
];

export const describeEntityAt = (offset) => {
  const ref = entityRefAt(offset);

  return ref === null ? `offset ${offset}` : describeRef(ref);
};
