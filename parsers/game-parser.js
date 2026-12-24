import { assert } from "../utils/assert.js";

export const GAME_LAYOUT = Object.freeze({
  pedestrians: Object.freeze({ offset: 32776, count: 256, entrySize: 92 }),
  vehicles: Object.freeze({ offset: 56328, count: 64, entrySize: 42 }),
  objects: Object.freeze({ offset: 59016, count: 400, entrySize: 30 }),
  weapons: Object.freeze({ offset: 71016, count: 512, entrySize: 36 }),
});

export const MAPINFOS_OFFSET = 113960;
const MAPINFOS_SIZE = 10;
const MAP_NUMBER_OFFSET = 0;

// Common entity header, offsets relative to the start of the entry
const TILE_I_OFFSET = 4;
const TILE_J_OFFSET = 6;
const TILE_K_OFFSET = 8;
const BASE_ANIM_OFFSET = 14;
const CURRENT_FRAME_OFFSET = 16;
const CURRENT_ANIM_OFFSET = 18;
const TYPE_OFFSET = 24;
const SUBTYPE_OFFSET = 25;
const ORIENTATION_OFFSET = 26;
const PEDESTRIAN_GROUP_OFFSET = 28;
const WEAPON_OWNER_OFFSET = 32;

const UNUSED_TYPE = 0;
const MAP_NUMBER_DIGITS = 2;

const KIND_PEDESTRIAN = "pedestrian";
const KIND_VEHICLE = "vehicle";
const KIND_OBJECT = "object";
const KIND_WEAPON = "weapon";

const readUint16 = (view, offset) => view.getUint16(offset, true);

const parseHeader = (view, base, index, kind) => ({
  index,
  kind,
  tileI: readUint16(view, base + TILE_I_OFFSET),
  tileJ: readUint16(view, base + TILE_J_OFFSET),
  tileK: readUint16(view, base + TILE_K_OFFSET),
  baseAnim: readUint16(view, base + BASE_ANIM_OFFSET),
  currentFrame: readUint16(view, base + CURRENT_FRAME_OFFSET),
  currentAnim: readUint16(view, base + CURRENT_ANIM_OFFSET),
  subtype: view.getUint8(base + SUBTYPE_OFFSET),
  orientation: readUint16(view, base + ORIENTATION_OFFSET),
});

// The libsyndicate documentation names the values 1 pedestrian, 2 agent, 4 police, 8 guard. Not verified.
const parsePedestrianExtra = (view, base) => ({
  group: view.getUint8(base + PEDESTRIAN_GROUP_OFFSET),
});

const parseWeaponExtra = (view, base) => ({
  ownerOffset: readUint16(view, base + WEAPON_OWNER_OFFSET),
});

const noExtra = () => ({});

const parseEntities = (view, { offset, count, entrySize }, kind, parseExtra = noExtra) => {
  const entities = [];

  for (let index = 0; index < count; index++) {
    const base = offset + index * entrySize;

    if (view.getUint8(base + TYPE_OFFSET) === UNUSED_TYPE) {
      continue;
    }

    entities.push(Object.freeze({ ...parseHeader(view, base, index, kind), ...parseExtra(view, base) }));
  }

  return entities;
};

/*
  Returns the used slots (type !== 0) of the four entity arrays of a GAMExx.DAT file
*/
export const parseGame = (bytes) => {
  assert(
    bytes.length >= MAPINFOS_OFFSET + MAPINFOS_SIZE,
    `Expected a GAME file of at least ${MAPINFOS_OFFSET + MAPINFOS_SIZE} bytes, got ${bytes.length}`
  );

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return {
    mapNumber: readUint16(view, MAPINFOS_OFFSET + MAP_NUMBER_OFFSET),
    pedestrians: parseEntities(view, GAME_LAYOUT.pedestrians, KIND_PEDESTRIAN, parsePedestrianExtra),
    vehicles: parseEntities(view, GAME_LAYOUT.vehicles, KIND_VEHICLE),
    objects: parseEntities(view, GAME_LAYOUT.objects, KIND_OBJECT),
    weapons: parseEntities(view, GAME_LAYOUT.weapons, KIND_WEAPON, parseWeaponExtra),
  };
};

export const mapFileName = (mapNumber) =>
  `MAP${String(mapNumber).padStart(MAP_NUMBER_DIGITS, "0")}.DAT`;
