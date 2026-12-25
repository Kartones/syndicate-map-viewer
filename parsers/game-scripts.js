import { assert } from "../utils/assert.js";
import {
  KIND_PEDESTRIAN,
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
  The meaning of a type is a deduction from the data. Nothing here was tested in the game.
*/
export const STEP_WALK = 1;
export const STEP_USE_VEHICLE = 2;

const POSITIONED_TYPES = Object.freeze([STEP_WALK, 8]);
const UNITS_PER_HALF_TILE_SHIFT = 7;
const HALF_TILE_CENTRE = 0x40;
const MAX_HALF_TILE = 255;
const HALF_TILES_PER_TILE_SHIFT = 1;
const REASON_NOT_A_WALK_STEP = `only a walk step (type ${STEP_WALK}) can move`;
const REASON_OUTSIDE = "the position is outside the map";

// The table of the level file has 128 x 128 tiles
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, zSize: 128 });

const entryOffset = (index) => SCENARIOS.offset + index * SCENARIOS.entrySize;

const isEntry = (index) => Number.isInteger(index) && index > 0 && index < SCENARIOS.count;

const readStep = (bytes, index) => {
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

const TYPE_NAMES = Object.freeze({
  [STEP_WALK]: () => "walk to point (deduced)",
  [STEP_USE_VEHICLE]: ({ link }) => `use ${link === NO_LINK ? "vehicle" : describeEntityAt(link)} (deduced)`,
});

export const stepTypeName = (step) => TYPE_NAMES[step.type]?.(step) ?? "meaning not known";

const isHalfTile = (value, tiles) =>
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
