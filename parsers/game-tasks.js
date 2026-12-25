import { assert } from "../utils/assert.js";
import { SEVERITY_ERROR, SEVERITY_INFO, SEVERITY_WARNING, finding } from "./game-findings.js";
import {
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  LINK_BASE,
  NO_LINK,
  PEDESTRIAN_GROUP_AGENT,
  PEDESTRIAN_GROUP_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  PLAYER_SETUP_OFFSET,
  SETUP_BODY_MODIFICATIONS_OFFSET,
  SETUP_PLAYERS_OFFSET,
  SETUP_TIME_BOMB_OFFSET,
  TASKS,
  TASK_A_OFFSET,
  TASK_B_OFFSET,
  TASK_COUNT_OFFSET,
  TASK_C_OFFSET,
  TASK_FLAGS_OFFSET,
  TASK_KIND_OFFSET,
  TASK_NEXT_OFFSET,
  TASK_PLAYER_OFFSET,
  TASK_PREVIOUS_OFFSET,
  TASK_SECOND_KIND_OFFSET,
  TASK_UNUSED_FLAG,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TILE_K_OFFSET,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
  arrayOfKind,
} from "./game-layout.js";
import {
  describeEntityAt,
  entityOffset,
  entityRefAt,
  isFreeTask,
  isUsed,
  readTaskTarget,
  readUint16,
  writeLink,
  writeUint16,
} from "./game-links.js";

/*
  The task records of a level file: the orders of the agents of the computer players (see "The task records at
  offset 114090" in doc/level-file-research.md). What the 60 level files show:
  - A free record is all 0 with the flag 64 in 46 files, and all 0 in 14 files. No file has the two forms. Two
    records with the player 0 have a next index of 1 and no other byte (GAME01.DAT and GAME19.DAT, record 4).
  - 234 records from 1 to 127 hold an order, in 114 lists. Each next index names a record whose previous index
    answers it, no list has a loop, the count is 0 and the flags are 0. Each record of a list has one player.
  - Record 0 has no next and no previous index, but in GAME18.DAT its next index is 1.
  - The 17 orders that name an entity hold a link, like the link fields of an entity, to a slot in use: a
    pedestrian for the kinds 8 and 9, a vehicle for the kind 10 and for the command 9, and one of each for the
    command 4. The position of the 20 walk orders is in entity units, at any place of a tile, with an altitude
    that is a whole level.
  - No list names a player that the setup does not have.
  Nothing here was tested in the game.
*/
const KIND_STOP = 0;
const KIND_COMMAND = 1;
const KIND_TIME_BOMB = 2;
const KIND_ATTACK = 3;
const KIND_OBJECTIVES = 4;
const KIND_GROUP_MODE = 5;
const KIND_SELF_DESTRUCT = 6;
const KIND_WAIT = 7;
const KIND_KILL = 8;
const KIND_PERSUADE = 9;
const KIND_DESTROY = 10;

const COMMAND_WALK = 3;
const COMMAND_GO_TO_ENTITY = 4;
const COMMAND_ENTER_VEHICLE = 9;
const COMMAND_ADRENALINE = 12;
const COMMAND_LEAVE_VEHICLE = 25;

const FIELD_COUNT = "count";
const FIELD_PLAYER = "player";
const FIELD_MODE = "mode";
const FIELD_LEVEL = "level";
const FIELD_POSITION = "position";
const FIELD_ENTITY = "entity";

const DEFAULT_RECORD = 0;
const NO_RECORD = 0;
const ANY_PLAYER = 255;
const FIRST_COMPUTER_PLAYER = 1;
const LAST_COMPUTER_PLAYER = 7;
const HUMAN_PLAYER = 0;
const NO_FLAGS = 0;
const STEP_UP = -1;
const STEP_DOWN = 1;

// The values of the game files for a new order: a wait of 10 decisions and the adrenaline level 255
const DEFAULT_WAIT = 10;
const DEFAULT_ADRENALINE = 255;
const MAX_ADRENALINE = 255;

// The game counts a wait down in a number of 2 bytes. The sign of that number is not known, so the count stays positive.
const MAX_WAIT = 32767;
const GROUP_MODE_ALONE = 0;
const GROUP_MODE_GROUP = 1;

// The table of the level file has 128 x 128 tiles, and an altitude has 2 bytes
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, ySize: 511, zSize: 128 });

const REASON_NOT_A_RECORD = "it is not a task record";
const REASON_FREE = "the record is free";
const REASON_DEFAULT = "record 0 is the default order";
const REASON_NO_FIELD = "this order has no number to change";
const REASON_OUTSIDE = "the position is outside the map";
const REASON_NO_SELECTION = "select an entity with the Entities tool first";
const REASON_UNUSED = "the slot is not in use";
const REASON_SAME_TARGET = "it is the target already";
const REASON_NOT_FIRST = "it is not the first record of a list";
const REASON_BROKEN_LIST = "the list of this record has broken links";
const REASON_PLAYER = `the player must be ${FIRST_COMPUTER_PLAYER} to ${LAST_COMPUTER_PLAYER} for one computer player, or ${ANY_PLAYER} for each computer player`;
const REASON_NOT_OFFERED = "the editor does not offer this order";
const REASON_NO_POSITION = "the order needs a position: this player has no agent, so select an entity to start the walk there";
const REASON_FIRST = "it is the first order of its list";
const REASON_LAST = "it is the last order of its list";
const REASON_STEP = "an order moves one place up or down";

const WARNING_NEVER_COMPLETES = "From the game code, this order never completes, and the orders after it do not run.";
const WARNING_NO_TIME_BOMB = `No computer agent gets a time bomb: the setup byte at offset ${PLAYER_SETUP_OFFSET + SETUP_TIME_BOMB_OFFSET} is 0.`;
const WARNING_NO_CHEST = `It needs a chest modification, and the body modification level of the setup (offset ${PLAYER_SETUP_OFFSET + SETUP_BODY_MODIFICATIONS_OFFSET}) is 0.`;
const WARNING_NO_HANDLER = "The game code has no handler for this kind.";
const WARNING_NO_ENTITY = "The order names no entity.";

export const CHECK_TASKS_NEW = "tasks-new";
export const CHECK_TASKS_LOADED = "tasks-loaded";
export const CHECK_TASK_TARGET = "task-target";
export const CHECK_TASK_ORDER = "task-order";

export const VIOLATION_NEXT_RANGE = "next-range";
export const VIOLATION_NEXT_FREE = "next-free";
export const VIOLATION_NEXT_PREV = "next-prev";
export const VIOLATION_LIST_PLAYER = "list-player";
export const VIOLATION_PREV_RANGE = "prev-range";
export const VIOLATION_PREV_NEXT = "prev-next";
export const VIOLATION_LOOP = "loop";
export const VIOLATION_COUNT = "count";
export const VIOLATION_FLAGS = "flags";
export const VIOLATION_DEFAULT_LINKED = "default-linked";

// The file offset that the first number of a record names when it is a link, or 0
const linkOf = ({ a }) => (a === NO_LINK ? NO_LINK : a + LINK_BASE);

const describeTarget = (link) => (link === NO_LINK ? "no entity" : describeEntityAt(link));

const describeTile = ({ a, b, c }) =>
  `tile ${Math.floor(a / UNITS_PER_TILE)}, ${Math.floor(b / UNITS_PER_TILE)}, level ${Math.floor(c / UNITS_PER_LEVEL)}`;

const describeAttack = ({ a }) => `attack the agents of player ${a}${a === HUMAN_PLAYER ? " (the human player)" : ""}`;

const describeGroupMode = ({ a }) =>
  `set the group mode to ${a}: ${a === GROUP_MODE_ALONE ? "each agent takes its own list" : "the agents work as a group"}`;

const entityField = (kinds) => Object.freeze({ name: FIELD_ENTITY, label: "Target", kinds: Object.freeze(kinds) });

const numberField = (name, label, source, min, max, start) => Object.freeze({ name, label, source, min, max, start });

/*
  The orders that the code of the game handles. id names the order in the menu of the editor, or is null for the
  order that the editor does not offer. kind and command are the bytes 7 and 8 of a record: the game reads the
  command only for kind 1. describe gives the order in plain words, where target is the link of the first number.
  field is the one number that an edit can change.
*/
const ORDERS = Object.freeze([
  { id: "walk", kind: KIND_COMMAND, command: COMMAND_WALK, name: "walk to a position", describe: (record) => `walk to ${describeTile(record)}`, field: { name: FIELD_POSITION, label: "Tile" } },
  { id: "enter-vehicle", kind: KIND_COMMAND, command: COMMAND_ENTER_VEHICLE, name: "get in a vehicle", describe: (_, target) => `get in ${describeTarget(target)}`, field: entityField([KIND_VEHICLE]) },
  { id: "leave-vehicle", kind: KIND_COMMAND, command: COMMAND_LEAVE_VEHICLE, name: "leave the vehicle", describe: () => "leave the vehicle", field: null },
  { id: "adrenaline", kind: KIND_COMMAND, command: COMMAND_ADRENALINE, name: "set the adrenaline level", describe: ({ b }) => `set the adrenaline level to ${b}`, field: numberField(FIELD_LEVEL, "Level", "b", 0, MAX_ADRENALINE, DEFAULT_ADRENALINE) },
  { id: "time-bomb", kind: KIND_TIME_BOMB, name: "use the time bomb", describe: () => "use the time bomb", field: null },
  { id: "attack", kind: KIND_ATTACK, name: "attack the agents of a player", describe: describeAttack, field: numberField(FIELD_PLAYER, "Player", "a", HUMAN_PLAYER, LAST_COMPUTER_PLAYER, HUMAN_PLAYER) },
  { id: "objectives", kind: KIND_OBJECTIVES, name: "do the objectives of the level", describe: () => "do the objectives of the level in their order", field: null },
  { id: "group-mode", kind: KIND_GROUP_MODE, name: "set the group mode", describe: describeGroupMode, field: numberField(FIELD_MODE, "Mode", "a", GROUP_MODE_ALONE, GROUP_MODE_GROUP, GROUP_MODE_ALONE) },
  { id: "self-destruct", kind: KIND_SELF_DESTRUCT, name: "destroy itself", describe: () => "destroy itself", field: null },
  { id: "wait", kind: KIND_WAIT, name: "wait", describe: ({ a }) => `wait ${a} decisions or until the squad is near`, field: numberField(FIELD_COUNT, "Decisions", "a", 1, MAX_WAIT, DEFAULT_WAIT) },
  { id: "kill", kind: KIND_KILL, name: "kill a pedestrian", describe: (_, target) => `kill ${describeTarget(target)}`, field: entityField([KIND_PEDESTRIAN]) },
  { id: "persuade", kind: KIND_PERSUADE, name: "persuade a pedestrian", describe: (_, target) => `persuade ${describeTarget(target)}`, field: entityField([KIND_PEDESTRIAN]) },
  { id: "destroy", kind: KIND_DESTROY, name: "destroy a vehicle", describe: (_, target) => `destroy ${describeTarget(target)}`, field: entityField([KIND_VEHICLE]) },
  { id: "stop", kind: KIND_STOP, name: "do nothing", describe: () => "do nothing: the list stops here", field: null },
  { id: null, kind: KIND_COMMAND, command: COMMAND_GO_TO_ENTITY, name: "go to an entity", describe: (_, target) => `go to ${describeTarget(target)}`, field: entityField([KIND_PEDESTRIAN, KIND_VEHICLE]) },
].map(Object.freeze));

/*
  The orders that the editor adds, as [{ id, text }]: each order of the game code but the one that never completes
*/
export const ORDER_MENU = Object.freeze(ORDERS.filter(({ id }) => id !== null).map(({ id, name }) => Object.freeze({ id, text: name })));

const findOrder = ({ kind, secondKind }) =>
  ORDERS.find((order) => order.kind === kind && (kind !== KIND_COMMAND || order.command === secondKind)) ?? null;

const findMenuOrder = (id) => ORDERS.find((order) => order.id !== null && order.id === id) ?? null;

const taskOffset = (index) => TASKS.offset + index * TASKS.entrySize;

const isRecord = (index) => Number.isInteger(index) && index >= 0 && index < TASKS.count;

const LIST_INDEXES = Object.freeze(Array.from({ length: TASKS.count - 1 }, (_, position) => position + 1));

const readRecord = (bytes, index) => {
  const offset = taskOffset(index);

  return {
    index,
    next: readUint16(bytes, offset + TASK_NEXT_OFFSET),
    prev: readUint16(bytes, offset + TASK_PREVIOUS_OFFSET),
    count: bytes[offset + TASK_COUNT_OFFSET],
    player: bytes[offset + TASK_PLAYER_OFFSET],
    flags: bytes[offset + TASK_FLAGS_OFFSET],
    kind: bytes[offset + TASK_KIND_OFFSET],
    secondKind: bytes[offset + TASK_SECOND_KIND_OFFSET],
    a: readUint16(bytes, offset + TASK_A_OFFSET),
    b: readUint16(bytes, offset + TASK_B_OFFSET),
    c: readUint16(bytes, offset + TASK_C_OFFSET),
    isFree: isFreeTask(bytes, index),
  };
};

/*
  The 128 task records: [{ index, next, prev, count, player, flags, kind, secondKind, a, b, c, isFree }].
  isFree is true for a record that the game never reads as an order (see isFreeTask in game-links.js).
*/
export const parseTaskRecords = (bytes) => Array.from({ length: TASKS.count }, (_, index) => readRecord(bytes, index));

export const readDefaultOrder = (bytes) => readRecord(bytes, DEFAULT_RECORD);

const isLive = (bytes, index) => isRecord(index) && index !== DEFAULT_RECORD && !isFreeTask(bytes, index);

/*
  The record after a record of a list, when the two links agree. The walk starts at a record with no previous
  record, so it cannot come to a record a second time: that record would name two records before it.
*/
const followNext = (bytes, record) => {
  const isNext = isLive(bytes, record.next) && readRecord(bytes, record.next).prev === record.index;

  return isNext ? readRecord(bytes, record.next) : null;
};

const readList = (bytes, first) => {
  const records = [readRecord(bytes, first)];
  let next = followNext(bytes, records[0]);

  while (next !== null) {
    records.push(next);
    next = followNext(bytes, next);
  }

  return { first, player: records[0].player, records, isSound: records.at(-1).next === NO_RECORD };
};

/*
  The lists of orders, in the order of their first records: [{ first, player, records, isSound }]. A list starts at
  a record from 1 to 127 that is not free and has no previous record. isSound is false when a link of the list
  breaks the rules: the list stops there.
*/
export const listTaskLists = (bytes) =>
  LIST_INDEXES.filter((index) => isLive(bytes, index) && readRecord(bytes, index).prev === NO_RECORD).map((index) => readList(bytes, index));

const FREE_FORM_ZERO = Object.freeze(new Array(TASKS.entrySize).fill(0));
const FREE_FORM_FLAG = Object.freeze(FREE_FORM_ZERO.map((byte, position) => (position === TASK_FLAGS_OFFSET ? TASK_UNUSED_FLAG : byte)));

const hasForm = (bytes, index, form) => form.every((byte, position) => bytes[taskOffset(index) + position] === byte);

// A record that an edit can take holds nothing but the mark of a free record
const isBlank = (bytes, index) => hasForm(bytes, index, FREE_FORM_ZERO) || hasForm(bytes, index, FREE_FORM_FLAG);

const findBlankRecord = (bytes) => LIST_INDEXES.find((index) => isBlank(bytes, index)) ?? null;

/*
  The number of records that an edit can take for a new order: the records from 1 to 127 that are all 0, or all 0
  with the flag 64
*/
export const countFreeRecords = (bytes) => LIST_INDEXES.filter((index) => isBlank(bytes, index)).length;

// The form of a free record of the file at hand: with the flag 64 when a record of the file has that flag
const freeFormOf = (bytes) =>
  LIST_INDEXES.some((index) => (bytes[taskOffset(index) + TASK_FLAGS_OFFSET] & TASK_UNUSED_FLAG) !== 0) ? FREE_FORM_FLAG : FREE_FORM_ZERO;

/*
  The order of a record in plain words, for example "wait 10 decisions or until the squad is near"
*/
export const describeOrder = (bytes, record) => {
  const order = findOrder(record);

  if (order !== null) {
    return order.describe(record, linkOf(record));
  }

  return record.kind === KIND_COMMAND
    ? `command ${record.secondKind}, which the editor does not offer`
    : `kind ${record.kind}, which the game code does not handle`;
};

const hasEntityField = (order) => order?.field?.name === FIELD_ENTITY;

const readTargetRef = (bytes, record) => {
  const ref = entityRefAt(readTaskTarget(bytes, record.index));

  return ref !== null && isUsed(bytes, entityOffset(ref)) ? ref : null;
};

/*
  What a click on the order shows: { ref } for the entity in use that it names, { position } in entity units for a
  walk order, or null
*/
export const orderTarget = (bytes, record) => {
  const order = findOrder(record);

  if (order?.field?.name === FIELD_POSITION) {
    return { position: { tileI: record.a, tileJ: record.b, tileK: record.c } };
  }

  const ref = hasEntityField(order) ? readTargetRef(bytes, record) : null;

  return ref === null ? null : { ref };
};

const readFieldValue = (record, field) => {
  if (field.name === FIELD_POSITION) {
    return { name: field.name, label: field.label, value: { tileI: record.a, tileJ: record.b, tileK: record.c } };
  }

  if (field.name === FIELD_ENTITY) {
    return { name: field.name, label: field.label, value: entityRefAt(linkOf(record)), kinds: [...field.kinds] };
  }

  return { name: field.name, label: field.label, value: record[field.source], min: field.min, max: field.max };
};


/*
  The one number of the order that an edit can change, or null: { name, label, value, min, max } for a number,
  { name: "position", label, value: { tileI, tileJ, tileK } } for a walk order and
  { name: "entity", label, value: { kind, index } | null, kinds } for an order that names an entity, where kinds
  lists the kinds of entity that the order takes
*/
export const orderField = (record) => {
  const field = findOrder(record)?.field ?? null;

  return field === null ? null : readFieldValue(record, field);
};

const withArticle = (kinds) => kinds.map((kind) => `a ${kind}`).join(" or ");

const describeKinds = (kinds) => `the target of this order must be ${withArticle(kinds)}`;

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const findTargetProblem = (bytes, record, { kinds }) => {
  const link = linkOf(record);
  const ref = entityRefAt(link);

  if (link === NO_LINK) {
    return WARNING_NO_ENTITY;
  }

  if (ref === null || !kinds.includes(ref.kind)) {
    return `${capitalize(describeKinds(kinds))}.`;
  }

  return isUsed(bytes, link) ? null : `${capitalize(describeEntityAt(link))} is not in use.`;
};

const readSetup = (bytes, fieldOffset) => bytes[PLAYER_SETUP_OFFSET + fieldOffset];

const isListStart = ({ index, prev }) => index !== DEFAULT_RECORD && prev === NO_RECORD;

const findPlayerProblem = (bytes, record) => {
  const players = readSetup(bytes, SETUP_PLAYERS_OFFSET);
  const isMissing = isListStart(record) && record.player !== ANY_PLAYER && record.player >= players;

  return isMissing
    ? `Player ${record.player} is not a computer player of this level: the setup byte at offset ${PLAYER_SETUP_OFFSET + SETUP_PLAYERS_OFFSET} gives ${players} players.`
    : null;
};

const findOrderProblems = (bytes, record, order) => {
  if (order === null) {
    return record.kind === KIND_COMMAND ? [] : [WARNING_NO_HANDLER];
  }

  const needsTimeBomb = order.kind === KIND_TIME_BOMB && readSetup(bytes, SETUP_TIME_BOMB_OFFSET) === 0;
  const needsChest = order.kind === KIND_SELF_DESTRUCT && readSetup(bytes, SETUP_BODY_MODIFICATIONS_OFFSET) === 0;

  return [
    ...(order.id === null ? [WARNING_NEVER_COMPLETES] : []),
    ...(needsTimeBomb ? [WARNING_NO_TIME_BOMB] : []),
    ...(needsChest ? [WARNING_NO_CHEST] : []),
  ];
};

const listProblems = (bytes, record) => {
  const order = findOrder(record);
  const targetProblem = hasEntityField(order) ? findTargetProblem(bytes, record, order.field) : null;
  const playerProblem = findPlayerProblem(bytes, record);

  return [
    ...findOrderProblems(bytes, record, order).map((text) => ({ category: CHECK_TASK_ORDER, text })),
    ...(targetProblem === null ? [] : [{ category: CHECK_TASK_TARGET, text: targetProblem }]),
    ...(playerProblem === null ? [] : [{ category: CHECK_TASK_ORDER, text: playerProblem }]),
  ];
};

/*
  What the code of the game does not do with the order, as sentences: an order that never completes, an order that
  needs a setup byte, a target that is not in use or of the wrong kind, and a list of a player that the level
  does not have
*/
export const orderWarnings = (bytes, record) => listProblems(bytes, record).map(({ text }) => text);

const checkNextLink = (bytes, record) => {
  if (record.next === NO_RECORD) {
    return [];
  }

  if (!isRecord(record.next)) {
    return [VIOLATION_NEXT_RANGE];
  }

  if (!isLive(bytes, record.next)) {
    return [VIOLATION_NEXT_FREE];
  }

  const next = readRecord(bytes, record.next);

  return [...(next.prev === record.index ? [] : [VIOLATION_NEXT_PREV]), ...(next.player === record.player ? [] : [VIOLATION_LIST_PLAYER])];
};

const checkPreviousLink = (bytes, record) => {
  if (record.prev === NO_RECORD) {
    return [];
  }

  if (!isRecord(record.prev)) {
    return [VIOLATION_PREV_RANGE];
  }

  return isLive(bytes, record.prev) && readRecord(bytes, record.prev).next === record.index ? [] : [VIOLATION_PREV_NEXT];
};

// A walk along the next links that does not end after as many steps as the file has records is in a loop
const isInLoop = (bytes, index) => {
  let current = index;
  let steps = 0;

  while (isLive(bytes, current) && steps <= TASKS.count) {
    current = readRecord(bytes, current).next;
    steps += 1;
  }

  return steps > TASKS.count;
};

const checkState = ({ count, flags }, canBeSkipped = true) => [
  ...(count === 0 ? [] : [VIOLATION_COUNT]),
  ...(flags === NO_FLAGS || (canBeSkipped && flags === TASK_UNUSED_FLAG) ? [] : [VIOLATION_FLAGS]),
];

// The flags of record 0 are 0 in each game file: the default order is never a record that the game skips
const checkDefaultRecord = (record) => [
  ...(record.next === NO_RECORD && record.prev === NO_RECORD ? [] : [VIOLATION_DEFAULT_LINKED]),
  ...checkState(record, false),
];

const checkLiveRecord = (bytes, record) => [
  ...checkNextLink(bytes, record),
  ...checkPreviousLink(bytes, record),
  ...(isInLoop(bytes, record.index) ? [VIOLATION_LOOP] : []),
  ...checkState(record),
];

const checkRecord = (bytes, record) => {
  if (record.index === DEFAULT_RECORD) {
    return checkDefaultRecord(record);
  }

  return record.isFree ? checkState({ count: 0, flags: record.flags }) : checkLiveRecord(bytes, record);
};

/*
  Returns the places where the task records do not follow the rules, as { type, index }:
  - next-range, prev-range: the index is not one of the 128 records.
  - next-free: the next index names a free record.
  - next-prev: the record after this one does not name it as its previous record.
  - prev-next: the record before this one does not name it as its next record.
  - list-player: the record after this one has a different player.
  - loop: the next links from this record never end.
  - count: the count is not 0. The game counts there the agents that took the list.
  - flags: the flags are not 0 or 64, or the flags of record 0 are not 0.
  - default-linked: record 0, the default order, has a next or a previous index.
  The game does not read the links or the count of a free record. GAME18.DAT has a default-linked record.
  The editor must not add a violation.
*/
export const validateTaskRecords = (bytes) =>
  parseTaskRecords(bytes).flatMap((record) => checkRecord(bytes, record).map((type) => ({ type, index: record.index })));

const checkInUse = (bytes, index) => {
  if (!isRecord(index)) {
    return REASON_NOT_A_RECORD;
  }

  return isFreeTask(bytes, index) ? REASON_FREE : null;
};

const isWholeBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

const checkNumber = ({ label, min, max }, value) =>
  isWholeBetween(value, min, max) ? null : `the ${label.toLowerCase()} must be a whole number from ${min} to ${max}`;

// An agent stands on the top of a tile, so the level after the highest tile is a valid altitude
const isInsideMap = (position, { xSize, ySize, zSize }) =>
  isWholeBetween(position?.tileI, 0, xSize * UNITS_PER_TILE - 1) &&
  isWholeBetween(position?.tileJ, 0, zSize * UNITS_PER_TILE - 1) &&
  isWholeBetween(position?.tileK, 0, ySize * UNITS_PER_LEVEL);

const checkPosition = (position, mapSize) => (isInsideMap(position, mapSize) ? null : REASON_OUTSIDE);

const isRef = (value) => value !== null && typeof value === "object" && arrayOfKind(value.kind) !== undefined && isWholeBetween(value.index, 0, arrayOfKind(value.kind).count - 1);

const checkEntity = (bytes, kinds, ref) => {
  if (ref === null || ref === undefined) {
    return REASON_NO_SELECTION;
  }

  if (!isRef(ref) || !kinds.includes(ref.kind)) {
    return describeKinds(kinds);
  }

  return isUsed(bytes, entityOffset(ref)) ? null : REASON_UNUSED;
};

const isSameRef = (a, b) => a !== null && a.kind === b.kind && a.index === b.index;

const checkFieldValue = (bytes, field, value, mapSize) => {
  if (field.name === FIELD_POSITION) {
    return checkPosition(value, mapSize);
  }

  if (field.name !== FIELD_ENTITY) {
    return checkNumber(field, value);
  }

  return checkEntity(bytes, field.kinds, value) ?? (isSameRef(field.value, value) ? REASON_SAME_TARGET : null);
};

/*
  Returns the reason why the number of the order of the record cannot become the value, or null when it can.
  The value is a whole number for a count, a player, a mode and a level, a position { tileI, tileJ, tileK } in
  entity units for a walk order and an entity { kind, index } for an order that names one. mapSize is
  { xSize, ySize, zSize } of the map of the level.
*/
export const checkSetOrderValue = (bytes, index, value, mapSize = FILE_MAP_SIZE) => {
  const reason = checkInUse(bytes, index);

  if (reason !== null) {
    return reason;
  }

  const field = orderField(readRecord(bytes, index));

  return field === null ? REASON_NO_FIELD : checkFieldValue(bytes, field, value, mapSize);
};

const writePosition = (bytes, offset, { tileI, tileJ, tileK }) => {
  writeUint16(bytes, offset + TASK_A_OFFSET, tileI);
  writeUint16(bytes, offset + TASK_B_OFFSET, tileJ);
  writeUint16(bytes, offset + TASK_C_OFFSET, tileK);
};

const NUMBER_OFFSETS = Object.freeze({ a: TASK_A_OFFSET, b: TASK_B_OFFSET });

const writeFieldValue = (bytes, offset, field, value) => {
  if (field.name === FIELD_POSITION) {
    return writePosition(bytes, offset, value);
  }

  if (field.name === FIELD_ENTITY) {
    return writeLink(bytes, offset + TASK_A_OFFSET, entityOffset(value));
  }

  return writeUint16(bytes, offset + NUMBER_OFFSETS[field.source], value);
};

const isSameBytes = (a, b) => a.every((byte, position) => byte === b[position]);

const keepUnchanged = (bytes, changed) => (isSameBytes(changed, bytes) ? bytes : changed);

/*
  Returns new level bytes where the number of the order of the record is the value: it writes the bytes of that
  number only. The edit must pass checkSetOrderValue.
*/
export const setOrderValue = (bytes, index, value) => {
  const reason = checkSetOrderValue(bytes, index, value);

  assert(reason === null, `Cannot change task record ${index}: ${reason}`);

  const changed = bytes.slice();

  writeFieldValue(changed, taskOffset(index), findOrder(readRecord(bytes, index)).field, value);

  return keepUnchanged(bytes, changed);
};

// The first record of the list that holds the record: the walk along the previous links ends there
const findFirst = (bytes, index) => {
  const seen = new Set();
  let current = index;

  while (isLive(bytes, current) && readRecord(bytes, current).prev !== NO_RECORD && !seen.has(current)) {
    seen.add(current);
    current = readRecord(bytes, current).prev;
  }

  return current;
};

// The list that holds the record, when each link of the list follows the rules, or null
const findSoundList = (bytes, index) => {
  const first = findFirst(bytes, index);
  const list = isLive(bytes, first) && readRecord(bytes, first).prev === NO_RECORD ? readList(bytes, first) : null;
  const isSound = list !== null && list.isSound && list.records.some((record) => record.index === index);

  return isSound ? list : null;
};

const checkMember = (bytes, index) => {
  if (index === DEFAULT_RECORD) {
    return REASON_DEFAULT;
  }

  return checkInUse(bytes, index) ?? (findSoundList(bytes, index) === null ? REASON_BROKEN_LIST : null);
};

const checkFirst = (bytes, index) => {
  const reason = checkInUse(bytes, index);

  if (reason !== null) {
    return reason;
  }

  if (index === DEFAULT_RECORD || readRecord(bytes, index).prev !== NO_RECORD) {
    return REASON_NOT_FIRST;
  }

  return findSoundList(bytes, index) === null ? REASON_BROKEN_LIST : null;
};

const isListPlayer = (player) => player === ANY_PLAYER || isWholeBetween(player, FIRST_COMPUTER_PLAYER, LAST_COMPUTER_PLAYER);

const checkPlayer = (player) => (isListPlayer(player) ? null : REASON_PLAYER);

/*
  Returns the reason why the list that starts at the record cannot get the player, or null when it can
*/
export const checkSetListPlayer = (bytes, first, player) => checkFirst(bytes, first) ?? checkPlayer(player);

/*
  Returns new level bytes where each record of the list that starts at the record has the player: 1 to 7 for one
  computer player, or 255 for each computer player. The edit must pass checkSetListPlayer.
*/
export const setListPlayer = (bytes, first, player) => {
  const reason = checkSetListPlayer(bytes, first, player);

  assert(reason === null, `Cannot change the player of the list at task record ${first}: ${reason}`);

  const changed = bytes.slice();

  readList(bytes, first).records.forEach(({ index }) => { changed[taskOffset(index) + TASK_PLAYER_OFFSET] = player; });

  return keepUnchanged(bytes, changed);
};

const checkStartValue = (bytes, { field }, { position = null, ref = null }) => {
  if (field?.name === FIELD_POSITION) {
    return position === null ? REASON_NO_POSITION : checkPosition(position, FILE_MAP_SIZE);
  }

  return field?.name === FIELD_ENTITY ? checkEntity(bytes, field.kinds, ref) : null;
};

const checkNewOrder = (bytes, id, defaults) => {
  const order = findMenuOrder(id);

  return order === null ? REASON_NOT_OFFERED : checkStartValue(bytes, order, defaults);
};

const checkBlankRecord = (bytes) => {
  const used = LIST_INDEXES.length - countFreeRecords(bytes);

  return findBlankRecord(bytes) === null ? `no free task record: ${used} of ${LIST_INDEXES.length} in use` : null;
};

const startValueOf = ({ field }, { position, ref }) => {
  if (field.name === FIELD_POSITION) {
    return position;
  }

  return field.name === FIELD_ENTITY ? ref : field.start;
};

// The kind, the command and the three numbers of a new order: 0 but for the number that the order uses
const writeOrder = (bytes, index, order, defaults) => {
  const offset = taskOffset(index);

  bytes.fill(0, offset + TASK_KIND_OFFSET, offset + TASKS.entrySize);
  bytes[offset + TASK_KIND_OFFSET] = order.kind;
  bytes[offset + TASK_SECOND_KIND_OFFSET] = order.command ?? 0;

  if (order.field !== null) {
    writeFieldValue(bytes, offset, order.field, startValueOf(order, defaults));
  }
};

const writeNewRecord = (bytes, index, { prev, player }, order, defaults) => {
  const offset = taskOffset(index);

  bytes.fill(0, offset, offset + TASKS.entrySize);
  writeUint16(bytes, offset + TASK_PREVIOUS_OFFSET, prev);
  bytes[offset + TASK_PLAYER_OFFSET] = player;
  writeOrder(bytes, index, order, defaults);
};

/*
  Returns the reason why the list that starts at the record cannot get the order id of ORDER_MENU at its end, or
  null when it can. defaults is { position, ref }: the position of a walk order in entity units and the entity of
  an order that names one.
*/
export const checkAddOrder = (bytes, first, id, defaults = {}) =>
  checkFirst(bytes, first) ?? checkNewOrder(bytes, id, defaults) ?? checkBlankRecord(bytes);

/*
  Returns { bytes, index }: new level bytes with the order after the last record of the list, and its record. The
  order goes to the lowest free record, and each byte of that record is written. A wait starts with 10 decisions,
  an attack with player 0, a group mode with 0 and an adrenaline level with 255. The edit must pass checkAddOrder.
*/
export const addOrder = (bytes, first, id, defaults = {}) => {
  const reason = checkAddOrder(bytes, first, id, defaults);

  assert(reason === null, `Cannot add an order to the list at task record ${first}: ${reason}`);

  const added = bytes.slice();
  const index = findBlankRecord(bytes);
  const list = readList(bytes, first);
  const last = list.records.at(-1).index;

  writeNewRecord(added, index, { prev: last, player: list.player }, findMenuOrder(id), defaults);
  writeUint16(added, taskOffset(last) + TASK_NEXT_OFFSET, index);

  return { bytes: added, index };
};

/*
  Returns the reason why a new list of the player cannot start with the order id of ORDER_MENU, or null when it can
*/
export const checkCreateList = (bytes, player, id, defaults = {}) =>
  checkPlayer(player) ?? checkNewOrder(bytes, id, defaults) ?? checkBlankRecord(bytes);

/*
  Returns { bytes, index }: new level bytes with a new list of one order for the player, in the lowest free record,
  with no previous and no next record. The edit must pass checkCreateList.
*/
export const createList = (bytes, player, id, defaults = {}) => {
  const reason = checkCreateList(bytes, player, id, defaults);

  assert(reason === null, `Cannot create a list: ${reason}`);

  const created = bytes.slice();
  const index = findBlankRecord(bytes);

  writeNewRecord(created, index, { prev: NO_RECORD, player }, findMenuOrder(id), defaults);

  return { bytes: created, index };
};

const freeRecord = (bytes, index, form) => bytes.set(form, taskOffset(index));

/*
  Returns the reason why the order of the record cannot leave its list, or null when it can
*/
export const checkRemoveOrder = (bytes, index) => checkMember(bytes, index);

/*
  Returns new level bytes without the order: the records around it name each other, and the record becomes free
  in the form of the free records of the file. When the first order goes, the second one becomes the first. The
  edit must pass checkRemoveOrder.
*/
export const removeOrder = (bytes, index) => {
  const reason = checkRemoveOrder(bytes, index);

  assert(reason === null, `Cannot remove task record ${index}: ${reason}`);

  const removed = bytes.slice();
  const { next, prev } = readRecord(bytes, index);

  if (prev !== NO_RECORD) {
    writeUint16(removed, taskOffset(prev) + TASK_NEXT_OFFSET, next);
  }

  if (next !== NO_RECORD) {
    writeUint16(removed, taskOffset(next) + TASK_PREVIOUS_OFFSET, prev);
  }

  freeRecord(removed, index, freeFormOf(bytes));

  return removed;
};

/*
  Returns the reason why the list that starts at the record cannot be deleted, or null when it can
*/
export const checkDeleteList = (bytes, first) => checkFirst(bytes, first);

/*
  Returns new level bytes where each record of the list is free, in the form of the free records of the file.
  The edit must pass checkDeleteList.
*/
export const deleteList = (bytes, first) => {
  const reason = checkDeleteList(bytes, first);

  assert(reason === null, `Cannot delete the list at task record ${first}: ${reason}`);

  const deleted = bytes.slice();
  const form = freeFormOf(bytes);

  readList(bytes, first).records.forEach(({ index }) => freeRecord(deleted, index, form));

  return deleted;
};

const isStep = (direction) => direction === STEP_UP || direction === STEP_DOWN;

const findNeighbour = (bytes, index, direction) => {
  const { next, prev } = readRecord(bytes, index);

  return direction === STEP_UP ? prev : next;
};

const checkNeighbour = (bytes, index, direction) => {
  if (findNeighbour(bytes, index, direction) !== NO_RECORD) {
    return null;
  }

  return direction === STEP_UP ? REASON_FIRST : REASON_LAST;
};

/*
  Returns the reason why the order cannot move one place in its list, or null when it can. direction is -1 for up
  and 1 for down.
*/
export const checkMoveOrder = (bytes, index, direction) =>
  checkMember(bytes, index) ?? (isStep(direction) ? null : REASON_STEP) ?? checkNeighbour(bytes, index, direction);

const readOrderBytes = (bytes, index) => bytes.slice(taskOffset(index) + TASK_KIND_OFFSET, taskOffset(index) + TASKS.entrySize);

/*
  Returns new level bytes where the order and the order before it (direction -1) or after it (direction 1) change
  places: the kind, the command and the three numbers of the two records swap, and each link stays. So the first
  record of the list stays the first record. The edit must pass checkMoveOrder.
*/
export const moveOrder = (bytes, index, direction) => {
  const reason = checkMoveOrder(bytes, index, direction);

  assert(reason === null, `Cannot move task record ${index}: ${reason}`);

  const moved = bytes.slice();
  const neighbour = findNeighbour(bytes, index, direction);

  moved.set(readOrderBytes(bytes, neighbour), taskOffset(index) + TASK_KIND_OFFSET);
  moved.set(readOrderBytes(bytes, index), taskOffset(neighbour) + TASK_KIND_OFFSET);

  return keepUnchanged(bytes, moved);
};

/*
  Returns the reason why the record cannot get the order id of ORDER_MENU in place of its order, or null when it can
*/
export const checkSetOrderKind = (bytes, index, id, defaults = {}) => checkInUse(bytes, index) ?? checkNewOrder(bytes, id, defaults);

/*
  Returns new level bytes where the record holds the order id of ORDER_MENU with its start value: it writes the
  kind, the command and the three numbers, and keeps the links, the player and the flags. This is the one edit of
  the structure of record 0, the default order. The edit must pass checkSetOrderKind.
*/
export const setOrderKind = (bytes, index, id, defaults = {}) => {
  const reason = checkSetOrderKind(bytes, index, id, defaults);

  assert(reason === null, `Cannot change the order of task record ${index}: ${reason}`);

  const changed = bytes.slice();

  writeOrder(changed, index, findMenuOrder(id), defaults);

  return keepUnchanged(bytes, changed);
};

const PEDESTRIAN_SLOTS = arrayOfKind(KIND_PEDESTRIAN).count;

const isAgentSlot = (bytes, index) => {
  const offset = entityOffset({ kind: KIND_PEDESTRIAN, index });

  return isUsed(bytes, offset) && bytes[offset + PEDESTRIAN_GROUP_OFFSET] === PEDESTRIAN_GROUP_AGENT;
};

/*
  A start position for a walk order of the player, in entity units, or null: the position of the first agent of
  the player, which is the first pedestrian of group 2 at or after the slot 8p. The player 255 stands for each
  computer player, so its orders start at the first agent of player 1.
*/
export const defaultWalkPosition = (bytes, player) => {
  const firstSlot = (player === ANY_PLAYER ? FIRST_COMPUTER_PLAYER : player) * PEDESTRIAN_SLOTS_PER_PLAYER;
  const slots = Array.from({ length: Math.max(PEDESTRIAN_SLOTS - firstSlot, 0) }, (_, position) => firstSlot + position);
  const agent = slots.find((index) => isAgentSlot(bytes, index));

  if (agent === undefined) {
    return null;
  }

  const offset = entityOffset({ kind: KIND_PEDESTRIAN, index: agent });

  return {
    tileI: readUint16(bytes, offset + TILE_I_OFFSET),
    tileJ: readUint16(bytes, offset + TILE_J_OFFSET),
    tileK: readUint16(bytes, offset + TILE_K_OFFSET),
  };
};

const violationKey = ({ type, index }) => `${type} ${index}`;

const countByType = (violations) =>
  [...Map.groupBy(violations, ({ type }) => type)].map(([type, group]) => `${group.length} ${type}`).join(", ");

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

const describeLoaded = (violations) =>
  violations.length === 0
    ? []
    : [finding(CHECK_TASKS_LOADED, SEVERITY_INFO, `the loaded file has ${plural(violations.length, "fault")} of the task records already: ${countByType(violations)}`)];

// A fault that the loaded file has is a fact of that file. One that it does not have is a fault of an edit.
const checkStructure = (bytes, loaded) => {
  const loadedKeys = new Set(validateTaskRecords(loaded).map(violationKey));
  const [known, added] = [true, false].map((isKnown) => validateTaskRecords(bytes).filter((violation) => loadedKeys.has(violationKey(violation)) === isKnown));

  return [
    ...added.map(({ type, index }) => finding(CHECK_TASKS_NEW, SEVERITY_ERROR, `new fault of the task records (${type}) at task record ${index}`)),
    ...describeLoaded(known),
  ];
};

const toFindingText = (text) => `${text[0].toLowerCase()}${text.slice(1, -1)}`;

const checkOrders = (bytes) =>
  parseTaskRecords(bytes)
    .filter((record) => !record.isFree)
    .flatMap((record) =>
      listProblems(bytes, record).map(({ category, text }) =>
        finding(category, SEVERITY_WARNING, `task record ${record.index} (${describeOrder(bytes, record)}): ${toFindingText(text)}`, readTargetRef(bytes, record))
      )
    );

/*
  The findings of the task records for the check report. loaded is the level as the editor loaded it: a fault of
  the links that the loaded file has is an information, and a new one is an error. An order that the game code
  cannot run or complete, and a target that is not in use, is a warning.
*/
export const checkTaskFindings = (bytes, loaded) => [...checkStructure(bytes, loaded), ...checkOrders(bytes)];
