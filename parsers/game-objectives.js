import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import { SEVERITY_INFO, SEVERITY_WARNING, finding } from "./game-findings.js";
import {
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  KIND_WEAPON,
  LINK_SIZE,
  NO_LINK,
  OBJECTIVES,
  OBJECTIVE_POSITION_OFFSET,
  OBJECTIVE_STATUS_OFFSET,
  OBJECTIVE_TYPE_OFFSET,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
  WEAPON_OWNER_OFFSET,
} from "./game-layout.js";
import { checkSlotRef, entityOffset, entityRefAt, isUsed, readLink, readUint16, writeLink, writeUint16 } from "./game-links.js";
import { FILE_MAP_SIZE, REASON_OUTSIDE, REASON_UNUSED, isInsideMap } from "./game-lists.js";
import { listScripts } from "./game-scripts.js";

/*
  The objectives of a level (see doc/input-files.md). What the 60 level files show:
  - The list ends at the first entry with the type 0. The files have 110 objectives, 5 at most in one file.
  - The game reads 8 entries (see game-layout.js). The status is 0 and the entries 5, 6 and 7 are 0 in each file.
  - The types 1, 2 and 3 name a pedestrian, the type 5 a weapon and the types 14 and 15 a vehicle.
    The type 16 has a position in entity units and no link. The types 10 and 11 have no target.
  - Each of the 30 positions of type 16 has an altitude that is a whole number of levels (128 units). The x and the
    y have no fixed place in the tile. No file has two objectives of type 16, and type 16 is the last one in each file.
  - No list has a hole. In GAME25 and GAME90 an entry after the end of the list holds old bytes with the type 0.
  - Two of the 5 objectives of type 3 hold old position bytes. The editor does not read a position for these types.
*/
const END_TYPE = 0;
const UINT16_RANGE = 0x10000;

/*
  The types that the code of the game handles, as [name, rule]: the rule tells when the game completes the
  objective (see "How the game decides that a mission ends" in doc/level-file-research.md). The names of the types
  2 and 5 come from the game files, and the others from the code.
*/
export const TYPE_GO_TO_PLACE = 16;

const TYPE_PROTECT = 3;
const STEP_MISSION_SUCCEEDS = 11;

// The kind of entity that the link of each type names in the 60 level files. The other types have no link.
const TARGET_KINDS = Object.freeze({
  1: KIND_PEDESTRIAN,
  2: KIND_PEDESTRIAN,
  3: KIND_PEDESTRIAN,
  5: KIND_WEAPON,
  14: KIND_VEHICLE,
  15: KIND_VEHICLE,
});

const OBJECTIVE_TYPES = Object.freeze({
  1: ["persuade a pedestrian", "Complete when the leader of the target is an agent of the squad. The mission fails if the target is dead."],
  2: ["kill a pedestrian", "Complete when the target is dead."],
  3: ["protect a pedestrian", "Never complete by this type. A script step of type 11 ends the mission. The mission fails if the target is dead."],
  5: ["get a weapon", "Complete when the owner of the weapon is an agent of the squad."],
  10: ["eliminate the police", "Complete when no police officer in the slots 8 and up is alive."],
  11: ["eliminate the agents of the computer players", "Complete when each agent of a computer player is dead or persuaded."],
  14: ["destroy a vehicle", "Complete when the vehicle is destroyed."],
  15: ["use a vehicle", "Complete when the driver of the vehicle is an agent of the squad. The mission fails if the vehicle is destroyed."],
  16: [
    "go to a place",
    "Complete when each living agent of the squad is within 3 tiles of the position. The game checks it only when each earlier objective is complete.",
  ],
});
const RULE_NO_HANDLER = "The game code has no handler for this type, so it never completes.";

export const MAX_OBJECTIVES = OBJECTIVES.count;

export const CHECK_OBJECTIVE_NONE = "objective-none";
export const CHECK_OBJECTIVE_ORDER = "objective-order";
export const CHECK_OBJECTIVE_PROTECT = "objective-protect";
export const CHECK_OBJECTIVE_HANDLER = "objective-handler";
export const CHECK_OBJECTIVE_TARGET = "objective-target";

const REASON_NOT_AN_OBJECTIVE = "it is not an objective of the level";
const REASON_FULL = `the level has ${MAX_OBJECTIVES} objectives, the most that the game reads`;
const REASON_FIRST = "it is the first objective";
const REASON_LAST = "it is the last objective";
const REASON_ONE_PLACE = "an objective moves one place up or down";
const REASON_NO_POSITION_TYPE = `only an objective of type ${TYPE_GO_TO_PLACE} has a position`;
const REASON_ZERO_POSITION = "the position 0, 0, 0 means no position";
const LOADED_NOTE = ". The loaded file has this already.";
const AXES = Object.freeze(["tileI", "tileJ", "tileK"]);
const REASON_NO_ENTITY = "the objective has no entity as its target";
const REASON_SAME = "it is the target already";

export const objectiveName = (type) => OBJECTIVE_TYPES[type]?.[0] ?? `type ${type}`;

/*
  When the game completes an objective of the type, as one or two short sentences
*/
export const objectiveRule = (type) => OBJECTIVE_TYPES[type]?.[1] ?? RULE_NO_HANDLER;

const entryOffset = (index) => OBJECTIVES.offset + index * OBJECTIVES.entrySize;

const readType = (bytes, index) => readUint16(bytes, entryOffset(index) + OBJECTIVE_TYPE_OFFSET);

const readStatus = (bytes, index) => {
  const offset = entryOffset(index) + OBJECTIVE_STATUS_OFFSET;

  return readUint16(bytes, offset) + readUint16(bytes, offset + LINK_SIZE) * UINT16_RANGE;
};

const readObjectivePosition = (bytes, index) => {
  const [tileI, tileJ, tileK] = [0, 1, 2].map((axis) =>
    readUint16(bytes, entryOffset(index) + OBJECTIVE_POSITION_OFFSET + axis * LINK_SIZE)
  );

  return tileI === 0 && tileJ === 0 && tileK === 0 ? null : { tileI, tileJ, tileK };
};

const readObjective = (bytes, index) => {
  const type = readType(bytes, index);

  return {
    index,
    status: readStatus(bytes, index),
    type,
    name: objectiveName(type),
    target: entityRefAt(readLink(bytes, entryOffset(index) + OBJECTIVES.linkOffset)),
    position: readObjectivePosition(bytes, index),
  };
};

const countObjectives = (bytes) => {
  const end = Array.from({ length: OBJECTIVES.count }, (_, index) => index).find((index) => readType(bytes, index) === END_TYPE);

  return end ?? OBJECTIVES.count;
};

/*
  The objectives of the level, in order: [{ index, status, type, name, target, position }].
  status is 0, or 1 when the game completed the objective. target is the entity that the link names, as
  { kind, index }, or null. position is { tileI, tileJ, tileK } in entity units, or null when the three numbers are 0.
*/
export const parseObjectives = (bytes) => {
  assertGameBytes(bytes);

  return Array.from({ length: countObjectives(bytes) }, (_, index) => readObjective(bytes, index));
};

const isSameRef = (a, b) => a.kind === b.kind && a.index === b.index;

/*
  The kind of entity that an objective of the type names, or null: the types 10, 11 and 16 name no entity
*/
export const objectiveTargetKind = (type) => TARGET_KINDS[type] ?? null;

/*
  The types that the code of the game handles, in order: [{ type, name, rule, targetKind, hasPosition }]
*/
export const listObjectiveTypes = () =>
  Object.keys(OBJECTIVE_TYPES)
    .map(Number)
    .map((type) => ({
      type,
      name: objectiveName(type),
      rule: objectiveRule(type),
      targetKind: objectiveTargetKind(type),
      hasPosition: type === TYPE_GO_TO_PLACE,
    }));

const hasHandler = (type) => type in OBJECTIVE_TYPES;

const checkNewTarget = (bytes, kind, target, ref) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  if (!isUsed(bytes, entityOffset(ref))) {
    return REASON_UNUSED;
  }

  if (ref.kind !== kind) {
    return `the target of the objective is a ${kind}`;
  }

  return target !== null && isSameRef(ref, target) ? REASON_SAME : null;
};

/*
  Returns the reason why the entity ref cannot become the target of the objective, or null when it can.
  The new target must be of the kind that the type names in the game files, or of the kind of the old target for
  a type with no handler: no game file shows what a type does with a different kind.
*/
export const checkRetarget = (bytes, index, ref) => {
  const objective = parseObjectives(bytes)[index];

  if (objective === undefined) {
    return REASON_NOT_AN_OBJECTIVE;
  }

  const kind = objectiveTargetKind(objective.type) ?? objective.target?.kind ?? null;

  return kind === null ? REASON_NO_ENTITY : checkNewTarget(bytes, kind, objective.target, ref);
};

/*
  Returns new level bytes where the objective names the entity ref: it writes the link only.
  The edit must pass checkRetarget.
*/
export const setObjectiveTarget = (bytes, index, ref) => {
  const reason = checkRetarget(bytes, index, ref);

  assert(reason === null, `Cannot set the target of objective ${index}: ${reason}`);

  const changed = bytes.slice();

  writeLink(changed, entryOffset(index) + OBJECTIVES.linkOffset, entityOffset(ref));

  return changed;
};

const isObjective = (bytes, index) => Number.isInteger(index) && index >= 0 && index < countObjectives(bytes);

const checkIsObjective = (bytes, index) => (isObjective(bytes, index) ? null : REASON_NOT_AN_OBJECTIVE);

const checkHandledType = (type) => (hasHandler(type) ? null : `the game code has no handler for the objective type ${type}`);

/*
  Returns the reason why the level cannot get one more objective of the type, or null when it can
*/
export const checkAddObjective = (bytes, type) => checkHandledType(type) ?? (countObjectives(bytes) === MAX_OBJECTIVES ? REASON_FULL : null);

// An entry after the end of the list can hold old bytes, which a longer list must not make an objective
const endListAt = (bytes, index) => {
  if (index < MAX_OBJECTIVES) {
    writeUint16(bytes, entryOffset(index) + OBJECTIVE_TYPE_OFFSET, END_TYPE);
  }
};

/*
  Returns new level bytes with one more objective of the type at the end of the list. It writes the 14 bytes of
  that entry: the status 0, the type, no link and no position. It also writes the type 0 to the entry after it, so
  that the list ends there. The edit must pass checkAddObjective.
*/
export const addObjective = (bytes, type) => {
  const reason = checkAddObjective(bytes, type);

  assert(reason === null, `Cannot add an objective: ${reason}`);

  const added = bytes.slice();
  const index = countObjectives(bytes);
  const offset = entryOffset(index);

  added.fill(0, offset, offset + OBJECTIVES.entrySize);
  writeUint16(added, offset + OBJECTIVE_TYPE_OFFSET, type);
  endListAt(added, index + 1);

  return added;
};

export const checkRemoveObjective = checkIsObjective;

/*
  Returns new level bytes without the objective: the entries after it move one place up, and the last entry of the
  list becomes 0. The list has no hole, like in the game files. The edit must pass checkRemoveObjective.
*/
export const removeObjective = (bytes, index) => {
  const reason = checkRemoveObjective(bytes, index);

  assert(reason === null, `Cannot remove objective ${index}: ${reason}`);

  const removed = bytes.slice();
  const end = entryOffset(countObjectives(bytes));

  removed.copyWithin(entryOffset(index), entryOffset(index + 1), end);
  removed.fill(0, end - OBJECTIVES.entrySize, end);

  return removed;
};

const checkNeighbour = (bytes, index, delta) => {
  if (delta !== 1 && delta !== -1) {
    return REASON_ONE_PLACE;
  }

  if (index + delta < 0) {
    return REASON_FIRST;
  }

  return index + delta >= countObjectives(bytes) ? REASON_LAST : null;
};

/*
  Returns the reason why the objective cannot move one place up (delta -1) or down (delta 1), or null when it can
*/
export const checkMoveObjective = (bytes, index, delta) => checkIsObjective(bytes, index) ?? checkNeighbour(bytes, index, delta);

/*
  Returns new level bytes where the objective and its neighbour change places: it swaps the 14 bytes of the two
  entries. The edit must pass checkMoveObjective.
*/
export const moveObjective = (bytes, index, delta) => {
  const reason = checkMoveObjective(bytes, index, delta);

  assert(reason === null, `Cannot move objective ${index}: ${reason}`);

  const moved = bytes.slice();
  const [from, to] = [entryOffset(index), entryOffset(index + delta)];

  moved.set(bytes.subarray(to, to + OBJECTIVES.entrySize), from);
  moved.set(bytes.subarray(from, from + OBJECTIVES.entrySize), to);

  return moved;
};

/*
  Returns the reason why the objective cannot get the type, or null when it can
*/
export const checkSetObjectiveType = (bytes, index, type) => checkIsObjective(bytes, index) ?? checkHandledType(type);

/*
  Returns new level bytes where the objective has the type. The link becomes 0 when the new type does not name the
  kind of the old target. The position bytes stay: the game reads them only for type 16.
  The edit must pass checkSetObjectiveType.
*/
export const setObjectiveType = (bytes, index, type) => {
  const reason = checkSetObjectiveType(bytes, index, type);

  assert(reason === null, `Cannot change the type of objective ${index}: ${reason}`);

  if (readType(bytes, index) === type) {
    return bytes;
  }

  const changed = bytes.slice();
  const { target } = readObjective(bytes, index);

  writeUint16(changed, entryOffset(index) + OBJECTIVE_TYPE_OFFSET, type);

  if (target?.kind !== objectiveTargetKind(type)) {
    writeLink(changed, entryOffset(index) + OBJECTIVES.linkOffset, NO_LINK);
  }

  return changed;
};

const checkPosition = (position, mapSize) => {
  if (!isInsideMap(position, mapSize)) {
    return REASON_OUTSIDE;
  }

  return AXES.every((axis) => position[axis] === 0) ? REASON_ZERO_POSITION : null;
};

const checkHasPosition = (bytes, index) => (readType(bytes, index) === TYPE_GO_TO_PLACE ? null : REASON_NO_POSITION_TYPE);

/*
  Returns the reason why the objective cannot get the position { tileI, tileJ, tileK } in entity units, or null
  when it can. mapSize is { xSize, ySize, zSize } of the map of the level.
*/
export const checkSetObjectivePosition = (bytes, index, position, mapSize) =>
  checkIsObjective(bytes, index) ?? checkHasPosition(bytes, index) ?? checkPosition(position, mapSize);

/*
  Returns new level bytes where the objective of type 16 has the position: it writes the three numbers only.
  The edit must pass checkSetObjectivePosition.
*/
export const setObjectivePosition = (bytes, index, position) => {
  const reason = checkSetObjectivePosition(bytes, index, position, FILE_MAP_SIZE);

  assert(reason === null, `Cannot set the position of objective ${index}: ${reason}`);

  const changed = bytes.slice();

  AXES.forEach((axis, place) => writeUint16(changed, entryOffset(index) + OBJECTIVE_POSITION_OFFSET + place * LINK_SIZE, position[axis]));

  return changed.every((byte, place) => byte === bytes[place]) ? bytes : changed;
};

const HALF_TILE = UNITS_PER_TILE / 2;

/*
  The position of an objective for a tile { x, z, level }: the centre of the tile, at the bottom of the level
*/
export const objectivePositionOfTile = ({ x, z, level }) => ({
  tileI: x * UNITS_PER_TILE + HALF_TILE,
  tileJ: z * UNITS_PER_TILE + HALF_TILE,
  tileK: level * UNITS_PER_LEVEL,
});

/*
  The position of an objective for the position of an entity: the same place, with the altitude at the bottom of
  its level, like each position of type 16 in the game files
*/
export const objectivePositionOfEntity = ({ tileI, tileJ, tileK }) => ({
  tileI,
  tileJ,
  tileK: Math.floor(tileK / UNITS_PER_LEVEL) * UNITS_PER_LEVEL,
});

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const label = ({ index, type }) => `objective ${index + 1} (${objectiveName(type)})`;

const warning = (index, category, text, ref = null, severity = SEVERITY_WARNING) => ({ index, category, severity, text, ref });

const isCarried = (bytes, ref) => ref.kind === KIND_WEAPON && readLink(bytes, entityOffset(ref) + WEAPON_OWNER_OFFSET) !== NO_LINK;

const describeTarget = (bytes, objective, kind) => {
  const { index, target } = objective;

  if (target === null) {
    return [warning(index, CHECK_OBJECTIVE_TARGET, `${label(objective)} has no target`)];
  }

  if (!isUsed(bytes, entityOffset(target))) {
    const text = `objective ${index + 1} names ${describeRef(target)}, a slot that is not in use. From the game code, this objective never completes`;

    return [warning(index, CHECK_OBJECTIVE_TARGET, text)];
  }

  if (target.kind !== kind) {
    return [warning(index, CHECK_OBJECTIVE_TARGET, `${label(objective)} names ${describeRef(target)}, and its type needs a ${kind}`, target)];
  }

  return isCarried(bytes, target)
    ? [warning(index, CHECK_OBJECTIVE_TARGET, `objective ${index + 1} names ${describeRef(target)}, which a pedestrian carries, so the editor does not draw it`, null, SEVERITY_INFO)]
    : [];
};

const checkTargetOf = (bytes, objective) => {
  const kind = objectiveTargetKind(objective.type);

  if (kind !== null) {
    return describeTarget(bytes, objective, kind);
  }

  const lacksPosition = objective.type === TYPE_GO_TO_PLACE && objective.position === null;

  return lacksPosition ? [warning(objective.index, CHECK_OBJECTIVE_TARGET, `${label(objective)} has no position`)] : [];
};

const checkOrderOf = (objective, count) =>
  objective.type === TYPE_GO_TO_PLACE && objective.index !== count - 1
    ? [warning(objective.index, CHECK_OBJECTIVE_ORDER, `${label(objective)} is not the last objective. From the game code, the game checks it only when each earlier objective is complete, so it must be the last one`)]
    : [];

const hasSuccessStep = (bytes) => listScripts(bytes).some(({ steps }) => steps.some(({ type }) => type === STEP_MISSION_SUCCEEDS));

const checkProtect = (objective, canSucceed) =>
  objective.type === TYPE_PROTECT && !canSucceed
    ? [warning(objective.index, CHECK_OBJECTIVE_PROTECT, `${label(objective)} never completes by itself, and no script of a pedestrian has a step of type ${STEP_MISSION_SUCCEEDS}, which makes the mission succeed`)]
    : [];

const checkHandlerOf = ({ index, type }) =>
  hasHandler(type) ? [] : [warning(index, CHECK_OBJECTIVE_HANDLER, `objective ${index + 1} has the type ${type}, which has no handler in the game code, so it never completes`)];

const NO_OBJECTIVE_WARNING = Object.freeze(
  warning(null, CHECK_OBJECTIVE_NONE, `the level has no objective. From the game code, the ${MAX_OBJECTIVES} entries then get the status 1 and the mission succeeds at once`)
);

/*
  What the code of the game does with the objectives that a designer must know, in the order of the objectives:
  [{ index, category, severity, text, ref }]. index is the objective, or null for the whole list. A text starts with
  a small letter and has no full stop. ref is an entity to show, or null.
  - no objective: the mission succeeds at once
  - type 16 that is not the last one
  - type 3 in a level where no script of a pedestrian has a step of type 11
  - a type with no handler, a target slot that is not in use, a missing target, a target of the wrong kind
*/
export const listObjectiveWarnings = (bytes) => {
  const objectives = parseObjectives(bytes);

  if (objectives.length === 0) {
    return [{ ...NO_OBJECTIVE_WARNING }];
  }

  const canSucceed = hasSuccessStep(bytes);

  return objectives.flatMap((objective) => [
    ...checkHandlerOf(objective),
    ...checkTargetOf(bytes, objective),
    ...checkOrderOf(objective, objectives.length),
    ...checkProtect(objective, canSucceed),
  ]);
};

// A level with no objective is normal for the multiplayer levels of the game, so a loaded one is an information
const severityOfLoaded = ({ category, severity }) => (category === CHECK_OBJECTIVE_NONE ? SEVERITY_INFO : severity);

/*
  The warnings of the objectives as findings for the check report. loaded is the level as the editor loaded it:
  a warning that it has too says so.
*/
export const checkObjectiveFindings = (bytes, loaded) => {
  const loadedTexts = new Set(listObjectiveWarnings(loaded).map(({ text }) => text));

  return listObjectiveWarnings(bytes).map((entry) =>
    loadedTexts.has(entry.text)
      ? finding(entry.category, severityOfLoaded(entry), `${entry.text}${LOADED_NOTE}`, entry.ref)
      : finding(entry.category, entry.severity, entry.text, entry.ref)
  );
};
