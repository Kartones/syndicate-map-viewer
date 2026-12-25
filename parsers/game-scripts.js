import { assert } from "../utils/assert.js";
import {
  KIND_PEDESTRIAN,
  LINK_BASE,
  NO_LINK,
  PEDESTRIAN_SCRIPT_CURRENT_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  SCENARIOS,
  SCENARIO_LEVEL_OFFSET,
  SCENARIO_NEXT_OFFSET,
  SCENARIO_TYPE_OFFSET,
  SCENARIO_X_OFFSET,
  SCENARIO_Z_OFFSET,
  UNITS_PER_LEVEL,
  arrayOfKind,
} from "./game-layout.js";
import { describeEntityAt, entityOffset, isUsed, readLink, readUint16 } from "./game-links.js";

/*
  The script of a pedestrian: a chain of entries of the scenario array (see doc/input-files.md).
  What the 60 level files show:
  - 490 pedestrians have a script. Each one has both fields: +40 names the first step and +38 the current step,
    which is the first step for 375 of them and a later step of the same chain for 114.
  - Each chain ends with a next value of 0, and no two pedestrians share an entry.
  - Each entry of type 1 (1140) and of type 8 (300) has a position inside the map. The other types do not.
  - The third position byte is a level: the tile below that level is visible and the tile at that level is
    transparent for 1388 of the 1459 positions that are inside the map.
  The code of the game has a handler for the types 1 to 11, and a script repeats from its first step after its last
  step (see doc/level-file-research.md). Nothing here was tested in the game.
*/
export const STEP_WALK = 1;
export const STEP_USE_VEHICLE = 2;
export const STEP_LEAVE_VEHICLE = 3;
export const STEP_WAIT_ON_TILE = 4;
export const STEP_WAIT = 5;
export const STEP_GO_TO_PEDESTRIAN = 6;
export const STEP_MISSION_FAILS = 7;
export const STEP_WAIT_FOR_AGENT = 8;
export const STEP_WALK_AROUND = 9;
export const STEP_TRAIN_STOP = 10;
export const STEP_MISSION_SUCCEEDS = 11;

// A count above this number ends a step of type 5 at once
export const MAX_WAIT_COUNT = 500;
const POSITIONED_TYPES = Object.freeze([STEP_WALK, STEP_WAIT_FOR_AGENT]);
const UNITS_PER_HALF_TILE_SHIFT = 7;
const HALF_TILE_CENTRE = 0x40;
const MAX_HALF_TILE = 255;
const HALF_TILES_PER_TILE_SHIFT = 1;
const REASON_NOT_A_WALK_STEP = `only a walk step (type ${STEP_WALK}) can move`;
const REASON_OUTSIDE = "the position is outside the map";

// The table of the level file has 128 x 128 tiles
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, zSize: 128 });

export const entryOffset = (index) => SCENARIOS.offset + index * SCENARIOS.entrySize;

export const isEntry = (index) => Number.isInteger(index) && index > 0 && index < SCENARIOS.count;

export const readStep = (bytes, index) => {
  const offset = entryOffset(index);

  return {
    index,
    type: bytes[offset + SCENARIO_TYPE_OFFSET],
    link: readLink(bytes, offset + SCENARIOS.linkOffset),
    x: bytes[offset + SCENARIO_X_OFFSET],
    z: bytes[offset + SCENARIO_Z_OFFSET],
    level: bytes[offset + SCENARIO_LEVEL_OFFSET],
  };
};

// The index of the entry that a script field or a next field names, or NaN when the value is not the start of an entry
const toIndex = (byteOffset) => byteOffset / SCENARIOS.entrySize;

const readSteps = (bytes, start) => {
  const steps = [];
  let index = start;

  while (index !== 0 && isEntry(index) && !steps.some((step) => step.index === index)) {
    steps.push(readStep(bytes, index));
    index = toIndex(readUint16(bytes, entryOffset(index) + SCENARIO_NEXT_OFFSET));
  }

  return { steps, isSound: index === 0 };
};

/*
  The script of the pedestrian ref, or null when it has none: { start, current, isSound, steps }.
  start and current are entry indexes. steps is the chain from the start: [{ index, type, link, x, z, level }], where
  link is the file offset of an entity or 0. isSound is false when the chain does not end with 0: it stops there.
*/
export const readScript = (bytes, ref) => {
  if (ref.kind !== KIND_PEDESTRIAN) {
    return null;
  }

  const offset = entityOffset(ref);
  const start = toIndex(readUint16(bytes, offset + PEDESTRIAN_SCRIPT_START_OFFSET));
  const current = toIndex(readUint16(bytes, offset + PEDESTRIAN_SCRIPT_CURRENT_OFFSET));

  return start === 0 && current === 0 ? null : { start, current, ...readSteps(bytes, start) };
};

/*
  The scripts of the level: [{ ref, start, current, isSound, steps }] for each pedestrian in use that has one
*/
export const listScripts = (bytes) => {
  const { count } = arrayOfKind(KIND_PEDESTRIAN);

  return Array.from({ length: count }, (_, index) => ({ kind: KIND_PEDESTRIAN, index }))
    .filter((ref) => isUsed(bytes, entityOffset(ref)))
    .map((ref) => ({ ref, script: readScript(bytes, ref) }))
    .filter(({ script }) => script !== null)
    .map(({ ref, script }) => ({ ref, ...script }));
};

export const hasPosition = ({ type }) => POSITIONED_TYPES.includes(type);

/*
  The position of a step in entity units: the centre of its half tile, at the bottom of its level
*/
export const stepPosition = ({ x, z, level }) => ({
  tileI: (x << UNITS_PER_HALF_TILE_SHIFT) | HALF_TILE_CENTRE,
  tileJ: (z << UNITS_PER_HALF_TILE_SHIFT) | HALF_TILE_CENTRE,
  tileK: level * UNITS_PER_LEVEL,
});

/*
  The count of a step of type 5: the raw number of its link field, which readStep gives as a file offset
*/
export const stepCount = ({ link }) => (link === NO_LINK ? 0 : link - LINK_BASE);

const NAME_NO_HANDLER = "no handler in the game code";

// The name of each type with no detail of the step, for a menu
const PLAIN_TYPE_NAMES = Object.freeze({
  [STEP_WALK]: "walk to a point",
  [STEP_USE_VEHICLE]: "go to a vehicle and use it",
  [STEP_LEAVE_VEHICLE]: "leave the vehicle",
  [STEP_WAIT_ON_TILE]: "wait until on the tile of an entity",
  [STEP_WAIT]: "wait for a count",
  [STEP_GO_TO_PEDESTRIAN]: "go to a pedestrian",
  [STEP_MISSION_FAILS]: "the mission fails",
  [STEP_WAIT_FOR_AGENT]: "wait until an agent is in the zone",
  [STEP_WALK_AROUND]: "walk around with no target",
  [STEP_TRAIN_STOP]: "the train stops and waits",
  [STEP_MISSION_SUCCEEDS]: "the mission succeeds at once",
});

/*
  The types that the code of the game handles, in order: [{ type, name }]
*/
export const STEP_TYPES = Object.freeze(
  Object.entries(PLAIN_TYPE_NAMES).map(([type, name]) => Object.freeze({ type: Number(type), name }))
);

const describeLinked = (link, fallback) => (link === NO_LINK ? fallback : describeEntityAt(link));

const describeWait = (count) =>
  `wait for ${count} game turns${count > MAX_WAIT_COUNT ? `, which ends at once: the count is above ${MAX_WAIT_COUNT}` : ""}`;

// Each name comes from what the code of the game does with the type (see doc/level-file-research.md)
const TYPE_NAMES = Object.freeze({
  [STEP_WALK]: () => "walk to a point",
  [STEP_USE_VEHICLE]: ({ link }) => `go to ${describeLinked(link, "a vehicle")} and use it`,
  [STEP_LEAVE_VEHICLE]: () => "leave the vehicle",
  [STEP_WAIT_ON_TILE]: ({ link }) => `wait until the pedestrian is on the tile of ${describeLinked(link, "the linked entity")}`,
  [STEP_WAIT]: (step) => describeWait(stepCount(step)),
  [STEP_GO_TO_PEDESTRIAN]: ({ link }) => `go to ${describeLinked(link, "the linked pedestrian")}, by car if that pedestrian drives`,
  [STEP_MISSION_FAILS]: () => "the mission fails",
  [STEP_WAIT_FOR_AGENT]: () => "wait until an agent is in the zone of 5 x 7 tiles from this point",
  [STEP_WALK_AROUND]: () => "walk around with no target",
  [STEP_TRAIN_STOP]: () => "the train stops and waits, and pedestrians can get in",
  [STEP_MISSION_SUCCEEDS]: () => "the mission succeeds at once",
});

export const stepTypeName = (step) => TYPE_NAMES[step.type]?.(step) ?? NAME_NO_HANDLER;

export const isHalfTile = (value, tiles) =>
  Number.isInteger(value) && value >= 0 && value <= MAX_HALF_TILE && value >> HALF_TILES_PER_TILE_SHIFT < tiles;

/*
  Returns the reason why the step cannot move to the half tile { x, z }, or null when it can.
  mapSize is { xSize, zSize } of the map of the level, in tiles.
*/
export const checkWalkPoint = (bytes, index, { x, z }, mapSize) => {
  if (!isEntry(index) || readStep(bytes, index).type !== STEP_WALK) {
    return REASON_NOT_A_WALK_STEP;
  }

  return isHalfTile(x, mapSize.xSize) && isHalfTile(z, mapSize.zSize) ? null : REASON_OUTSIDE;
};

/*
  Returns new level bytes with the step of type 1 at the half tile { x, z }: it writes the two position bytes only.
  The edit must pass checkWalkPoint. The editor checks the size of the loaded map itself.
*/
export const setWalkPoint = (bytes, index, { x, z }) => {
  const reason = checkWalkPoint(bytes, index, { x, z }, FILE_MAP_SIZE);

  assert(reason === null, `Cannot move step ${index}: ${reason}`);

  const offset = entryOffset(index);

  if (bytes[offset + SCENARIO_X_OFFSET] === x && bytes[offset + SCENARIO_Z_OFFSET] === z) {
    return bytes;
  }

  const changed = bytes.slice();

  changed[offset + SCENARIO_X_OFFSET] = x;
  changed[offset + SCENARIO_Z_OFFSET] = z;

  return changed;
};
