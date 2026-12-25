import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import { SEVERITY_ERROR, SEVERITY_INFO, SEVERITY_WARNING, finding } from "./game-findings.js";
import { listComputerAgentSlots } from "./game-info.js";
import {
  FLAGS_OFFSET,
  FLAG_NOT_DRAWN,
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  LINK_BASE,
  NO_LINK,
  PEDESTRIAN_FLAGS_11_OFFSET,
  PEDESTRIAN_NEXT_STATUS_OFFSET,
  PEDESTRIAN_SCRIPT_CURRENT_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  PEDESTRIAN_STATUS_OFFSET,
  SCENARIOS,
  SCENARIO_LEVEL_OFFSET,
  SCENARIO_NEXT_OFFSET,
  SCENARIO_TYPE_OFFSET,
  SCENARIO_X_OFFSET,
  SCENARIO_Z_OFFSET,
  SUBTYPE_OFFSET,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TILE_K_OFFSET,
  UNITS_PER_LEVEL,
  arrayOfKind,
} from "./game-layout.js";
import { checkSlotRef, entityOffset, entityRefAt, isUsed, readLink, readUint16, writeLink, writeUint16 } from "./game-links.js";
import { FILE_MAP_SIZE, isAltitude } from "./game-lists.js";
import {
  MAX_WAIT_COUNT,
  STEP_GO_TO_PEDESTRIAN,
  STEP_MISSION_FAILS,
  STEP_MISSION_SUCCEEDS,
  STEP_TRAIN_STOP,
  STEP_TYPES,
  STEP_USE_VEHICLE,
  STEP_WAIT,
  STEP_WAIT_ON_TILE,
  entryOffset,
  hasPosition,
  isEntry,
  isHalfTile,
  listScripts,
  readScript,
  readStep,
  stepCount,
} from "./game-scripts.js";
import { FLAG_DEAD, FLAG_WALKS_AROUND, STATUS_RUNS_SCRIPT, STATUS_STANDS, writeDefaultStatus } from "./game-status.js";

/*
  The edits of the script of a pedestrian (see game-scripts.js and doc/level-file-research.md).
  What the 60 level files show:
  - Entry 0 is never a step: its type is 0, and offset 0 means "no step". 2172 entries have a type. 1416 of them are
    in the scripts of the 490 pedestrians with a script, and 756 in 239 chains are in no script (6 of these have the
    type 16 and hold an old wind block). The editor never writes to an entry that is in no script.
  - An entry that is not in use is all 0, but in 20 files its byte 5 holds one filler value of the file (186 to 238).
    Entry 0 has that form in each file, so byte 5 of entry 0 is the filler of the file. In 6 files the entries 897
    and 952 have the type 0 and other bytes: they are not free.
  - No pedestrian with a script has the status 0. 66 have the status 1, each with byte 10 = 4 and byte 11 = 0.
    15 of them hold 0 at +88, +84, +46 and +50, like a pedestrian that stands: this is the form that the editor
    writes. The other 51 hold 1 at +88 and a target position, so the game ran a step of them before.
  - A step of type 1 or 8 holds a position and no link. A step of type 2 names a vehicle (154 of 154), one of type 6
    a pedestrian (6 of 6), and one of type 5 holds a count from 10 to 500. The other types hold no link.
  - Of the 6812 pedestrians with no script and the status 0 or 29, 6795 hold 0 at +44, +46 and +50. A pedestrian that
    stands has byte 11 = 0 and +88 = 0 (2111 of 2112), and one that walks around has byte 11 = 16 and +88 = 29
    (4687 of 4700).
  - Each of the 10 steps of type 10 is in the script of the driver of a train head (vehicle subtype 5).
  Nothing here was tested in the game.
*/
export const END_STANDING = "standing";
export const END_WANDER = "wander";

export const SCRIPT_BAD_START = "bad-start";
export const SCRIPT_BROKEN_CHAIN = "broken-chain";
export const SCRIPT_UNUSED_STEP = "unused-step";
export const SCRIPT_SHARED_ENTRY = "shared-entry";
export const SCRIPT_CURRENT_OUTSIDE = "current-outside";
export const SCRIPT_ORPHAN = "orphan";
export const SCRIPT_ENTRY_ZERO = "entry-zero";

export const CHECK_SCRIPT_NEW = "script-new";
export const CHECK_SCRIPT_LOADED = "script-loaded";
export const CHECK_SCRIPT_IGNORED = "script-ignored";
export const CHECK_SCRIPT_STEP = "script-step";
export const CHECK_SCRIPT_STATUS = "script-status";
export const CHECK_SCRIPT_MISSION = "script-mission";

export const MIN_WAIT_COUNT = 1;
export const DEFAULT_WAIT_COUNT = 50;
export const MOVE_UP = -1;
export const MOVE_DOWN = 1;

const PEDESTRIAN_VEHICLE_OFFSET = 36;
const PEDESTRIAN_TARGET_OFFSET = 44;
const PEDESTRIAN_TARGET_X_OFFSET = 46;
const PEDESTRIAN_TARGET_Z_OFFSET = 50;
const FILLER_OFFSET = 5;
const UNITS_PER_HALF_TILE_SHIFT = 7;
const FIRST_TRAIN_HEAD_SUBTYPE = 5;
const LAST_TRAIN_HEAD_SUBTYPE = 8;
const FIRST_TYPE = STEP_TYPES[0].type;
const LAST_TYPE = STEP_TYPES.at(-1).type;
const MAX_LEVEL = 255;
const NO_FIELDS = Object.freeze({ link: NO_LINK, x: 0, z: 0, level: 0 });

// Byte 11 of the pedestrian after the delete of its script. The default status follows from it.
const END_FLAGS = Object.freeze({ [END_STANDING]: 0, [END_WANDER]: FLAG_WALKS_AROUND });

// The kind of entity that the link of a step names, by step type
const TARGET_KINDS = Object.freeze({
  [STEP_USE_VEHICLE]: KIND_VEHICLE,
  [STEP_WAIT_ON_TILE]: KIND_PEDESTRIAN,
  [STEP_GO_TO_PEDESTRIAN]: KIND_PEDESTRIAN,
});

const REASON_NOT_A_STEP = "it is not a step of the script of a pedestrian";
const REASON_BROKEN_SCRIPT = "the chain of the script does not end correctly";
const REASON_SHARED = "another script uses an entry of this script";
const REASON_TYPE = `the game code handles the step types ${FIRST_TYPE} to ${LAST_TYPE}`;
const REASON_NO_POSITION = "only a step of type 1 or 8 has a position";
const REASON_OUTSIDE = "the position is outside the map";
const REASON_NO_TARGET = "only a step of type 2, 4 or 6 names an entity";
const REASON_UNUSED = "the slot is not in use";
const REASON_ITSELF = "it is the pedestrian of the script";
const REASON_NO_COUNT = "only a step of type 5 has a count";
const REASON_COUNT = `the count must be a whole number from ${MIN_WAIT_COUNT} to ${MAX_WAIT_COUNT}: the game ends a larger count at once`;
const REASON_ONLY_STEP = "it is the only step: delete the script";
const REASON_FIRST = "it is the first step";
const REASON_LAST = "it is the last step";
const REASON_NOT_A_PEDESTRIAN = "only a pedestrian has a script";
const REASON_HAS_SCRIPT = "it has a script already";
const REASON_NO_SCRIPT = "it has no script";
const REASON_DEAD = "it is dead";
const REASON_IN_VEHICLE = "it is inside a vehicle: take it out first";
const REASON_END_STATE = "the state after the delete must be standing or wander";

const PEDESTRIANS = arrayOfKind(KIND_PEDESTRIAN);
const ENTRY_INDEXES = Object.freeze(Array.from({ length: SCENARIOS.count }, (_, index) => index));
const STEP_INDEXES = Object.freeze(ENTRY_INDEXES.slice(1));

const readType = (bytes, index) => bytes[entryOffset(index) + SCENARIO_TYPE_OFFSET];

const readNextIndex = (bytes, index) => readUint16(bytes, entryOffset(index) + SCENARIO_NEXT_OFFSET) / SCENARIOS.entrySize;

const isHandledType = (type) => Number.isInteger(type) && type >= FIRST_TYPE && type <= LAST_TYPE;

/*
  The filler of the entries that are not in use: byte 5 of entry 0, which is never a step
*/
export const findScriptFiller = (bytes) => bytes[entryOffset(0) + FILLER_OFFSET];

const hasFreeForm = (bytes, index, filler) =>
  bytes.subarray(entryOffset(index), entryOffset(index) + SCENARIOS.entrySize).every((byte, position) => byte === (position === FILLER_OFFSET ? filler : 0));

const listPedestrianScriptFields = (bytes) =>
  Array.from({ length: PEDESTRIANS.count }, (_, index) => entityOffset({ kind: KIND_PEDESTRIAN, index }))
    .filter((offset) => isUsed(bytes, offset))
    .flatMap((offset) => [PEDESTRIAN_SCRIPT_START_OFFSET, PEDESTRIAN_SCRIPT_CURRENT_OFFSET].map((field) => readUint16(bytes, offset + field)));

// The entries that a pedestrian or the next field of an entry with a type names
const listNamedEntries = (bytes) => {
  const fromEntries = STEP_INDEXES.filter((index) => readType(bytes, index) !== 0).map((index) => readNextIndex(bytes, index));
  const fromPedestrians = listPedestrianScriptFields(bytes).map((value) => value / SCENARIOS.entrySize);

  return new Set([...fromEntries, ...fromPedestrians]);
};

const indexesByBytes = new WeakMap();

const buildIndex = (bytes) => {
  const scripts = listScripts(bytes);
  const owners = new Map();
  const shared = new Set();

  scripts.forEach((script) =>
    script.steps.forEach((step, order) => {
      if (owners.has(step.index)) {
        shared.add(step.index);
      }

      owners.set(step.index, { ref: script.ref, script, order });
    })
  );

  const filler = findScriptFiller(bytes);
  const named = listNamedEntries(bytes);
  const free = STEP_INDEXES.filter((index) => hasFreeForm(bytes, index, filler) && !named.has(index));

  return { scripts, owners, shared, free };
};

// The editor treats level bytes as immutable, so the scripts of a byte array are read one time
const indexOf = (bytes) => {
  if (!indexesByBytes.has(bytes)) {
    indexesByBytes.set(bytes, buildIndex(bytes));
  }

  return indexesByBytes.get(bytes);
};

/*
  The number of entries that a new step can use. A free entry is not entry 0, has the form of an entry that is not
  in use in this file, and no pedestrian and no entry with a type names it.
*/
export const countFreeEntries = (bytes) => indexOf(bytes).free.length;

// The lowest free entry, or null
export const findFreeEntry = (bytes) => indexOf(bytes).free[0] ?? null;

/*
  The script that holds the entry: { ref, script, order }, where order is the place of the step from 0, or null
*/
export const findStepOwner = (bytes, index) => indexOf(bytes).owners.get(index) ?? null;

const describeUse = (bytes) => `no free script entry: ${STEP_INDEXES.length - countFreeEntries(bytes)} of ${STEP_INDEXES.length} in use`;

const checkFreeEntry = (bytes) => (findFreeEntry(bytes) === null ? describeUse(bytes) : null);

const checkSound = (bytes, script) => {
  if (!script.isSound || script.steps.length === 0) {
    return REASON_BROKEN_SCRIPT;
  }

  return script.steps.some((step) => indexOf(bytes).shared.has(step.index)) ? REASON_SHARED : null;
};

// The reason why the editor cannot change the step, or null: the step must be in the sound script of a pedestrian
const checkStep = (bytes, index) => {
  const owner = findStepOwner(bytes, index);

  return owner === null ? REASON_NOT_A_STEP : checkSound(bytes, owner.script);
};

const pedestrianOffset = (ref) => entityOffset(ref);

const readFlags10 = (bytes, ref) => bytes[pedestrianOffset(ref) + FLAGS_OFFSET];

const isDead = (bytes, ref) => (bytes[pedestrianOffset(ref) + PEDESTRIAN_FLAGS_11_OFFSET] & FLAG_DEAD) !== 0;

const isOffTheMap = (bytes, ref) => (readFlags10(bytes, ref) & FLAG_NOT_DRAWN) !== 0;

// A dead body and a pedestrian inside a vehicle both have bit 1 of byte 10, and a dead one has bit 1 of byte 11
const checkOnTheMap = (bytes, ref) => {
  if (isDead(bytes, ref)) {
    return REASON_DEAD;
  }

  return isOffTheMap(bytes, ref) ? REASON_IN_VEHICLE : null;
};

const ownerHalfTile = (bytes, ref) => {
  const offset = pedestrianOffset(ref);

  return {
    x: readUint16(bytes, offset + TILE_I_OFFSET) >> UNITS_PER_HALF_TILE_SHIFT,
    z: readUint16(bytes, offset + TILE_J_OFFSET) >> UNITS_PER_HALF_TILE_SHIFT,
    level: Math.floor(readUint16(bytes, offset + TILE_K_OFFSET) / UNITS_PER_LEVEL),
  };
};

// The place of a new step with a position: the last step with a position before it, or the place of the pedestrian
const defaultPlace = (bytes, ref, stepsBefore) => {
  const { x, z, level } = stepsBefore.findLast(hasPosition) ?? ownerHalfTile(bytes, ref);

  return { x, z, level };
};

// The link field of a type that names no entity can hold a different number, such as the count of a wait step
const isTargetOf = (type, old) => type in TARGET_KINDS && old.type in TARGET_KINDS && entityRefAt(old.link)?.kind === TARGET_KINDS[type];

// The fields that a step of the type keeps from the step that it replaces
const keptFields = (type, old) => ({
  ...(hasPosition({ type }) && hasPosition(old) ? { x: old.x, z: old.z, level: old.level } : {}),
  ...(isTargetOf(type, old) ? { link: old.link } : {}),
});

/*
  The fields of a new step of the type, like the steps of the game files: a position for the types 1 and 8, a
  count for the type 5 and nothing for the other types. A step that names an entity starts with no link.
*/
const freshFields = (bytes, type, ref, stepsBefore) => ({
  ...NO_FIELDS,
  ...(hasPosition({ type }) ? defaultPlace(bytes, ref, stepsBefore) : {}),
  ...(type === STEP_WAIT ? { link: DEFAULT_WAIT_COUNT + LINK_BASE } : {}),
});

const writeStep = (bytes, index, { next, link, x, z, level, type }) => {
  const offset = entryOffset(index);

  writeUint16(bytes, offset + SCENARIO_NEXT_OFFSET, next);
  writeLink(bytes, offset + SCENARIOS.linkOffset, link);
  bytes[offset + SCENARIO_X_OFFSET] = x;
  bytes[offset + SCENARIO_Z_OFFSET] = z;
  bytes[offset + SCENARIO_LEVEL_OFFSET] = level;
  bytes[offset + SCENARIO_TYPE_OFFSET] = type;
};

const freeEntry = (bytes, index, filler) => {
  const offset = entryOffset(index);

  bytes.fill(0, offset, offset + SCENARIOS.entrySize);
  bytes[offset + FILLER_OFFSET] = filler;
};

const toNext = (index) => index * SCENARIOS.entrySize;

const isSameBytes = (a, b) => a.every((byte, position) => byte === b[position]);

// Returns the bytes that came in when the edit changed nothing
const applyEdit = (bytes, write) => {
  const changed = bytes.slice();

  write(changed);

  return isSameBytes(changed, bytes) ? bytes : changed;
};

/*
  Returns the reason why the step cannot get the type, or null when it can
*/
export const checkStepType = (bytes, index, type) => checkStep(bytes, index) ?? (isHandledType(type) ? null : REASON_TYPE);

/*
  Returns new level bytes where the step has the type. It writes each byte of the entry but the next field. The
  step keeps its position when the old type and the new type have one, and its link when the old type names an entity
  and it is of the kind of the new type. In each other case it gets the fields of a new step. The edit must pass checkStepType.
*/
export const setStepType = (bytes, index, type) => {
  const reason = checkStepType(bytes, index, type);

  assert(reason === null, `Cannot change step ${index}: ${reason}`);

  const { ref, script, order } = findStepOwner(bytes, index);
  const old = script.steps[order];

  if (old.type === type) {
    return bytes;
  }

  const fields = { ...freshFields(bytes, type, ref, script.steps.slice(0, order)), ...keptFields(type, old) };

  return applyEdit(bytes, (changed) => writeStep(changed, index, { ...fields, type, next: toNext(script.steps[order + 1]?.index ?? 0) }));
};

const isLevel = (level, levels) => Number.isInteger(level) && isAltitude(level * UNITS_PER_LEVEL, Math.min(levels, MAX_LEVEL));

const checkPlace = ({ x, z, level }, { xSize, ySize, zSize }) => {
  if (!isHalfTile(x, xSize) || !isHalfTile(z, zSize)) {
    return REASON_OUTSIDE;
  }

  return isLevel(level, ySize) ? null : `the level must be a whole number from 0 to ${Math.min(ySize, MAX_LEVEL)}`;
};

/*
  Returns the reason why the step cannot go to the half tile { x, z } at the level, or null when it can.
  mapSize is { xSize, ySize, zSize } of the map of the level, in tiles. The largest level in the game files is the
  number of levels of the map.
*/
export const checkStepPosition = (bytes, index, place, mapSize) => {
  const reason = checkStep(bytes, index);

  if (reason !== null) {
    return reason;
  }

  return hasPosition(readStep(bytes, index)) ? checkPlace(place, mapSize) : REASON_NO_POSITION;
};

/*
  Returns new level bytes with the step of type 1 or 8 at the half tile { x, z } and the level: it writes the three
  position bytes only. The edit must pass checkStepPosition. The editor checks the size of the loaded map itself.
*/
export const setStepPosition = (bytes, index, { x, z, level }) => {
  const reason = checkStepPosition(bytes, index, { x, z, level }, FILE_MAP_SIZE);

  assert(reason === null, `Cannot move step ${index}: ${reason}`);

  return applyEdit(bytes, (changed) => {
    const offset = entryOffset(index);

    changed[offset + SCENARIO_X_OFFSET] = x;
    changed[offset + SCENARIO_Z_OFFSET] = z;
    changed[offset + SCENARIO_LEVEL_OFFSET] = level;
  });
};

const withArticle = (kind) => `a ${kind}`;

const checkTargetEntity = (bytes, index, type, target) => {
  const reason = checkSlotRef(target);

  if (reason !== null) {
    return reason;
  }

  if (!isUsed(bytes, entityOffset(target))) {
    return REASON_UNUSED;
  }

  if (target.kind !== TARGET_KINDS[type]) {
    return `a step of type ${type} names ${withArticle(TARGET_KINDS[type])}`;
  }

  const { ref } = findStepOwner(bytes, index);

  return target.kind === ref.kind && target.index === ref.index ? REASON_ITSELF : null;
};

/*
  Returns the reason why the step cannot name the entity target = { kind, index }, or null when it can.
  A step of type 2 names a vehicle, and a step of type 4 or 6 a pedestrian.
*/
export const checkStepTarget = (bytes, index, target) => {
  const reason = checkStep(bytes, index);

  if (reason !== null) {
    return reason;
  }

  const { type } = readStep(bytes, index);

  return type in TARGET_KINDS ? checkTargetEntity(bytes, index, type, target) : REASON_NO_TARGET;
};

/*
  Returns new level bytes where the step names the entity: it writes the link only. The edit must pass checkStepTarget.
*/
export const setStepTarget = (bytes, index, target) => {
  const reason = checkStepTarget(bytes, index, target);

  assert(reason === null, `Cannot set the target of step ${index}: ${reason}`);

  return applyEdit(bytes, (changed) => writeLink(changed, entryOffset(index) + SCENARIOS.linkOffset, entityOffset(target)));
};

const isCount = (count) => Number.isInteger(count) && count >= MIN_WAIT_COUNT && count <= MAX_WAIT_COUNT;

/*
  Returns the reason why the step cannot wait for the count, or null when it can
*/
export const checkStepCount = (bytes, index, count) => {
  const reason = checkStep(bytes, index);

  if (reason !== null) {
    return reason;
  }

  if (readStep(bytes, index).type !== STEP_WAIT) {
    return REASON_NO_COUNT;
  }

  return isCount(count) ? null : REASON_COUNT;
};

/*
  Returns new level bytes where the step of type 5 waits for the count, in game turns: it writes the link field only,
  which holds the count as a plain number. The edit must pass checkStepCount.
*/
export const setStepCount = (bytes, index, count) => {
  const reason = checkStepCount(bytes, index, count);

  assert(reason === null, `Cannot set the count of step ${index}: ${reason}`);

  return applyEdit(bytes, (changed) => writeUint16(changed, entryOffset(index) + SCENARIOS.linkOffset, count));
};

/*
  Returns the reason why a new step of the type cannot go after the step afterIndex, or null when it can
*/
export const checkAddStep = (bytes, afterIndex, type) =>
  checkStep(bytes, afterIndex) ?? (isHandledType(type) ? null : REASON_TYPE) ?? checkFreeEntry(bytes);

/*
  Returns { bytes, index }: new level bytes with a new step of the type after the step afterIndex, and the entry of
  the new step, which is the lowest free entry. It writes the 8 bytes of that entry and the next field of the step
  before it. The edit must pass checkAddStep.
*/
export const addStep = (bytes, afterIndex, type) => {
  const reason = checkAddStep(bytes, afterIndex, type);

  assert(reason === null, `Cannot add a step after step ${afterIndex}: ${reason}`);

  const { ref, script, order } = findStepOwner(bytes, afterIndex);
  const index = findFreeEntry(bytes);
  const added = bytes.slice();
  const fields = freshFields(bytes, type, ref, script.steps.slice(0, order + 1));

  writeStep(added, index, { ...fields, type, next: toNext(script.steps[order + 1]?.index ?? 0) });
  writeUint16(added, entryOffset(afterIndex) + SCENARIO_NEXT_OFFSET, toNext(index));

  return { bytes: added, index };
};

const checkNotOnlyStep = (bytes, index) => (findStepOwner(bytes, index).script.steps.length === 1 ? REASON_ONLY_STEP : null);

/*
  Returns the reason why the step cannot leave its script, or null when it can. A script keeps one step at least.
*/
export const checkRemoveStep = (bytes, index) => checkStep(bytes, index) ?? checkNotOnlyStep(bytes, index);

const writeScriptFields = (bytes, ref, start, current) => {
  writeUint16(bytes, pedestrianOffset(ref) + PEDESTRIAN_SCRIPT_START_OFFSET, toNext(start));
  writeUint16(bytes, pedestrianOffset(ref) + PEDESTRIAN_SCRIPT_CURRENT_OFFSET, toNext(current));
};

// The first step leaves: the script starts at the next step. The current step stays when it is one of the other steps.
const removeFirstStep = (bytes, ref, { steps, current }) => {
  const [, ...others] = steps;
  const start = others[0].index;

  writeScriptFields(bytes, ref, start, others.some(({ index }) => index === current) ? current : start);
};

const removeLaterStep = (bytes, ref, script, order) => {
  const { index } = script.steps[order];
  const next = script.steps[order + 1]?.index ?? 0;

  writeUint16(bytes, entryOffset(script.steps[order - 1].index) + SCENARIO_NEXT_OFFSET, toNext(next));

  if (script.current === index) {
    writeScriptFields(bytes, ref, script.start, script.start);
  }
};

/*
  Returns new level bytes without the step: the step before it, or the pedestrian, names the step after it, and
  the entry gets the form of an entry that is not in use in this file. The current step stays when it is a different
  step of the script, and is the first step in each other case. The edit must pass checkRemoveStep.
*/
export const removeStep = (bytes, index) => {
  const reason = checkRemoveStep(bytes, index);

  assert(reason === null, `Cannot remove step ${index}: ${reason}`);

  const { ref, script, order } = findStepOwner(bytes, index);
  const removed = bytes.slice();

  if (order === 0) {
    removeFirstStep(removed, ref, script);
  } else {
    removeLaterStep(removed, ref, script, order);
  }

  freeEntry(removed, index, findScriptFiller(bytes));

  return removed;
};

const checkNeighbour = (bytes, index, direction) => {
  const { script, order } = findStepOwner(bytes, index);

  if (script.steps[order + direction] !== undefined) {
    return null;
  }

  return direction === MOVE_UP ? REASON_FIRST : REASON_LAST;
};

/*
  Returns the reason why the step cannot move one place up (direction -1) or down (direction 1), or null when it can
*/
export const checkMoveStep = (bytes, index, direction) => checkStep(bytes, index) ?? checkNeighbour(bytes, index, direction);

const readContent = (bytes, index) => bytes.slice(entryOffset(index) + SCENARIOS.linkOffset, entryOffset(index) + SCENARIOS.entrySize);

/*
  Returns new level bytes where the step and its neighbour change places. The two entries swap their content (the
  link, the position and the type) and keep their next fields, so the chain, the first step and the current step
  of the pedestrian stay as they are. The edit must pass checkMoveStep.
*/
export const moveStep = (bytes, index, direction) => {
  const reason = checkMoveStep(bytes, index, direction);

  assert(reason === null, `Cannot move step ${index}: ${reason}`);

  const { script, order } = findStepOwner(bytes, index);
  const neighbour = script.steps[order + direction].index;

  return applyEdit(bytes, (moved) => {
    moved.set(readContent(bytes, neighbour), entryOffset(index) + SCENARIOS.linkOffset);
    moved.set(readContent(bytes, index), entryOffset(neighbour) + SCENARIOS.linkOffset);
  });
};

const checkPedestrian = (bytes, ref) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  if (ref.kind !== KIND_PEDESTRIAN) {
    return REASON_NOT_A_PEDESTRIAN;
  }

  return isUsed(bytes, pedestrianOffset(ref)) ? null : REASON_UNUSED;
};

const checkNoScript = (bytes, ref) => (readScript(bytes, ref) === null ? null : REASON_HAS_SCRIPT);

/*
  Returns the reason why the pedestrian ref cannot get a script that starts with a step of the type, or null
*/
export const checkCreateScript = (bytes, ref, type) =>
  checkPedestrian(bytes, ref) ??
  checkNoScript(bytes, ref) ??
  checkOnTheMap(bytes, ref) ??
  (isHandledType(type) ? null : REASON_TYPE) ??
  checkFreeEntry(bytes);

/*
  Returns { bytes, index }: new level bytes where the pedestrian has a script of one step of the type, in the lowest
  free entry. The pedestrian names the step as its first and its current step and gets the status 1, with 0 in byte
  11 and in the status that comes next, like the pedestrians of the game files that did not run a step yet.
  The edit must pass checkCreateScript.
*/
export const createScript = (bytes, ref, type) => {
  const reason = checkCreateScript(bytes, ref, type);

  assert(reason === null, `Cannot give a script to ${ref?.kind} ${ref?.index}: ${reason}`);

  const index = findFreeEntry(bytes);
  const created = bytes.slice();
  const offset = pedestrianOffset(ref);

  writeStep(created, index, { ...freshFields(bytes, type, ref, []), type, next: 0 });
  writeScriptFields(created, ref, index, index);
  created[offset + PEDESTRIAN_STATUS_OFFSET] = STATUS_RUNS_SCRIPT;
  created[offset + PEDESTRIAN_FLAGS_11_OFFSET] = 0;
  created[offset + PEDESTRIAN_NEXT_STATUS_OFFSET] = STATUS_STANDS;

  return { bytes: created, index };
};

const checkHasSoundScript = (bytes, ref) => {
  const script = readScript(bytes, ref);

  return script === null ? REASON_NO_SCRIPT : checkSound(bytes, script);
};

/*
  Returns the reason why the editor cannot free the entries of the script of the pedestrian, or null when it can.
  A pedestrian with no script passes.
*/
export const checkReleaseScript = (bytes, ref) => {
  const reason = checkPedestrian(bytes, ref);

  if (reason !== null || readScript(bytes, ref) === null) {
    return reason;
  }

  return checkHasSoundScript(bytes, ref);
};

/*
  Returns new level bytes where each entry of the script of the pedestrian has the form of an entry that is not in
  use in this file. It does not write to the slot of the pedestrian: the caller deletes the pedestrian or clears
  its script fields. For a pedestrian with no script it returns the bytes that came in.
  The edit must pass checkReleaseScript.
*/
export const releaseScript = (bytes, ref) => {
  const reason = checkReleaseScript(bytes, ref);

  assert(reason === null, `Cannot free the script of ${ref?.kind} ${ref?.index}: ${reason}`);

  const script = readScript(bytes, ref);

  if (script === null) {
    return bytes;
  }

  const released = bytes.slice();

  script.steps.forEach((step) => freeEntry(released, step.index, findScriptFiller(bytes)));

  return released;
};

/*
  Returns the reason why the script of the pedestrian cannot be deleted with the end state, or null when it can.
  endState is END_STANDING or END_WANDER.
*/
export const checkDeleteScript = (bytes, ref, endState) =>
  checkPedestrian(bytes, ref) ??
  checkHasSoundScript(bytes, ref) ??
  checkOnTheMap(bytes, ref) ??
  (endState in END_FLAGS ? null : REASON_END_STATE);

const CLEARED_FIELDS = Object.freeze([
  PEDESTRIAN_SCRIPT_CURRENT_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  PEDESTRIAN_TARGET_OFFSET,
  PEDESTRIAN_TARGET_X_OFFSET,
  PEDESTRIAN_TARGET_Z_OFFSET,
]);

/*
  Returns new level bytes where the pedestrian has no script. The entries of the script become free. The pedestrian
  gets 0 in its script fields and in the target fields at +44, +46 and +50, and the end state: standing (status 0,
  byte 11 = 0, next status 0) or wander (status 29, byte 11 = 16, next status 29).
  The edit must pass checkDeleteScript.
*/
export const deleteScript = (bytes, ref, endState) => {
  const reason = checkDeleteScript(bytes, ref, endState);

  assert(reason === null, `Cannot delete the script of ${ref?.kind} ${ref?.index}: ${reason}`);

  const deleted = releaseScript(bytes, ref);
  const offset = pedestrianOffset(ref);

  CLEARED_FIELDS.forEach((field) => writeUint16(deleted, offset + field, 0));
  deleted[offset + PEDESTRIAN_FLAGS_11_OFFSET] = END_FLAGS[endState];
  writeDefaultStatus(deleted, offset);

  return deleted;
};

const listUsedPedestrians = (bytes) =>
  Array.from({ length: PEDESTRIANS.count }, (_, index) => ({ kind: KIND_PEDESTRIAN, index })).filter((ref) =>
    isUsed(bytes, pedestrianOffset(ref))
  );

const readScriptField = (bytes, ref, field) => readUint16(bytes, pedestrianOffset(ref) + field) / SCENARIOS.entrySize;

const isStepField = (value) => value === 0 || isEntry(value);

const violation = (type, index) => ({ type, index });

const validatePedestrian = (bytes, ref) => {
  const start = readScriptField(bytes, ref, PEDESTRIAN_SCRIPT_START_OFFSET);
  const current = readScriptField(bytes, ref, PEDESTRIAN_SCRIPT_CURRENT_OFFSET);

  if (start === 0 && current === 0) {
    return [];
  }

  if (!isEntry(start) || !isStepField(current)) {
    return [violation(SCRIPT_BAD_START, ref.index)];
  }

  const { steps, isSound } = readScript(bytes, ref);

  return [
    ...(isSound ? [] : [violation(SCRIPT_BROKEN_CHAIN, ref.index)]),
    ...(steps.some((step) => step.index === current) ? [] : [violation(SCRIPT_CURRENT_OUTSIDE, ref.index)]),
    ...steps.filter((step) => step.type === 0).map((step) => violation(SCRIPT_UNUSED_STEP, step.index)),
  ];
};

const validateEntries = (bytes) => {
  const { owners, shared } = indexOf(bytes);

  return [
    ...(readType(bytes, 0) === 0 ? [] : [violation(SCRIPT_ENTRY_ZERO, 0)]),
    ...[...shared].map((index) => violation(SCRIPT_SHARED_ENTRY, index)),
    ...STEP_INDEXES.filter((index) => readType(bytes, index) !== 0 && !owners.has(index)).map((index) => violation(SCRIPT_ORPHAN, index)),
  ];
};

/*
  Returns the places where the scripts do not follow the rules, as { type, index }:
  - bad-start: the script fields of the pedestrian index do not name an entry.
  - broken-chain: the chain of the script of the pedestrian index does not end with 0.
  - current-outside: the current step of the pedestrian index is not in its script.
  - unused-step: the entry index is in a script and has the type 0.
  - shared-entry: the entry index is in two scripts.
  - orphan: the entry index has a type and is in no script.
  - entry-zero: entry 0 has a type. Offset 0 means "no step", so entry 0 is never a step.
  The original game files have 756 orphans and nothing else. The editor must not add one.
*/
export const validateScripts = (bytes) => {
  assertGameBytes(bytes);

  return [...listUsedPedestrians(bytes).flatMap((ref) => validatePedestrian(bytes, ref)), ...validateEntries(bytes)];
};

const isSquadBlock = (ref) => ref.index < PEDESTRIAN_SLOTS_PER_PLAYER;

/*
  The reason why the game does not run the script of the pedestrian, as a sentence, or null. From the code of the
  game, the game sets the status of a computer agent to 0 when the level starts, and it deletes or controls the
  pedestrians of the block of the human player.
*/
export const findIgnoredReason = (bytes, ref) => {
  if (isSquadBlock(ref)) {
    return `The game does not run this script: the slots 0 to ${PEDESTRIAN_SLOTS_PER_PLAYER - 1} are the block of the human player.`;
  }

  return listComputerAgentSlots(bytes).includes(ref.index)
    ? "The game does not run this script: the setup makes this pedestrian a computer agent and sets its status to 0."
    : null;
};

const isTrainDriver = (bytes, ref) => {
  const vehicle = readLink(bytes, pedestrianOffset(ref) + PEDESTRIAN_VEHICLE_OFFSET);
  const subtype = entityRefAt(vehicle)?.kind === KIND_VEHICLE ? bytes[vehicle + SUBTYPE_OFFSET] : 0;

  return subtype >= FIRST_TRAIN_HEAD_SUBTYPE && subtype <= LAST_TRAIN_HEAD_SUBTYPE;
};

const STEP_PROBLEMS = Object.freeze([
  ({ type }) => (isHandledType(type) ? null : `The game code has no handler for the type ${type}.`),
  ({ type, link }) => (type === STEP_USE_VEHICLE && entityRefAt(link)?.kind !== KIND_VEHICLE ? "It names no vehicle." : null),
  (step) => (step.type === STEP_WAIT && stepCount(step) > MAX_WAIT_COUNT ? `The count is above ${MAX_WAIT_COUNT}, so the wait ends at once.` : null),
  ({ type }, isDriver) => (type === STEP_TRAIN_STOP && !isDriver ? "In the game files only the driver of a train head has this step." : null),
]);

/*
  What can go wrong with a step in the game, as sentences. isDriver is true for the driver of a train head.
*/
export const listStepProblems = (step, isDriver) => STEP_PROBLEMS.map((check) => check(step, isDriver)).filter((text) => text !== null);

export const endsMission = ({ type }) => type === STEP_MISSION_FAILS || type === STEP_MISSION_SUCCEEDS;

/*
  The problems of the steps of the script of the pedestrian: [{ index, texts }] for each step that has one
*/
export const listScriptProblems = (bytes, ref) => {
  const isDriver = isTrainDriver(bytes, ref);

  return (readScript(bytes, ref)?.steps ?? [])
    .map((step) => ({ index: step.index, texts: listStepProblems(step, isDriver) }))
    .filter(({ texts }) => texts.length > 0);
};

export const hasStandingStatus = (bytes, ref) => bytes[pedestrianOffset(ref) + PEDESTRIAN_STATUS_OFFSET] === STATUS_STANDS;

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const violationKey = ({ type, index }) => `${type} ${index}`;

const describeViolation = ({ type, index }) =>
  type === SCRIPT_BAD_START || type === SCRIPT_BROKEN_CHAIN || type === SCRIPT_CURRENT_OUTSIDE
    ? { text: `pedestrian ${index}`, ref: { kind: KIND_PEDESTRIAN, index } }
    : { text: `script entry ${index}`, ref: null };

const countByType = (violations) =>
  [...Map.groupBy(violations, ({ type }) => type)].map(([type, group]) => `${group.length} ${type}`).join(", ");

const checkInvariants = (bytes, loaded) => {
  const loadedKeys = new Set(validateScripts(loaded).map(violationKey));
  const [known, added] = [true, false].map((isKnown) => validateScripts(bytes).filter((item) => loadedKeys.has(violationKey(item)) === isKnown));

  return [
    ...added.map((item) => {
      const { text, ref } = describeViolation(item);

      return finding(CHECK_SCRIPT_NEW, SEVERITY_ERROR, `new script fault (${item.type}) at ${text}`, ref);
    }),
    ...(known.length === 0
      ? []
      : [finding(CHECK_SCRIPT_LOADED, SEVERITY_INFO, `the loaded file has ${known.length} script faults already: ${countByType(known)}. The editor does not use these entries.`)]),
  ];
};

const checkScript = (bytes, { ref, steps }) => {
  const ignored = findIgnoredReason(bytes, ref);
  const who = describeRef(ref);
  const endings = steps.filter(endsMission);

  return [
    ...(ignored === null ? [] : [finding(CHECK_SCRIPT_IGNORED, SEVERITY_WARNING, `${who} has a script. ${ignored}`, ref)]),
    ...(hasStandingStatus(bytes, ref)
      ? [finding(CHECK_SCRIPT_STATUS, SEVERITY_WARNING, `${who} has a script and the status 0. From the game code, a pedestrian with the status 0 never starts its script.`, ref)]
      : []),
    ...listScriptProblems(bytes, ref).flatMap(({ index, texts }) =>
      texts.map((text) => finding(CHECK_SCRIPT_STEP, SEVERITY_WARNING, `${who}, script entry ${index}: ${text}`, ref))
    ),
    ...endings.map((step) =>
      finding(
        CHECK_SCRIPT_MISSION,
        SEVERITY_INFO,
        `${who}, script entry ${step.index}: a step of type ${step.type} makes the mission ${step.type === STEP_MISSION_FAILS ? "fail" : "succeed"} at once`,
        ref
      )
    ),
  ];
};

/*
  The findings of the scripts for the check report. loaded is the level as the editor loaded it: a fault of the
  rules of validateScripts that the loaded file does not have is an error.
*/
export const checkScriptFindings = (bytes, loaded) => [
  ...checkInvariants(bytes, loaded),
  ...indexOf(bytes).scripts.flatMap((script) => checkScript(bytes, script)),
];
