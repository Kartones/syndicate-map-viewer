import { assert } from "../utils/assert.js";
import {
  BASE_ANIM_OFFSET,
  CURRENT_ANIM_OFFSET,
  CURRENT_FRAME_OFFSET,
  FLAGS_OFFSET,
  KIND_OBJECT,
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  KIND_WEAPON,
  MAPINFOS_OFFSET,
  MAPINFOS_SIZE,
  MAP_NUMBER_OFFSET,
  ORIENTATION_OFFSET,
  PEDESTRIAN_GROUP_OFFSET,
  SUBTYPE_OFFSET,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  TILE_K_OFFSET,
  TYPE_OFFSET,
  UNUSED_TYPE,
  WEAPON_OWNER_OFFSET,
  arrayOfKind,
} from "./game-layout.js";

const MAP_NUMBER_DIGITS = 2;

const readUint16 = (view, offset) => view.getUint16(offset, true);

const parseHeader = (view, base, index, kind) => ({
  index,
  kind,
  tileI: readUint16(view, base + TILE_I_OFFSET),
  tileJ: readUint16(view, base + TILE_J_OFFSET),
  tileK: readUint16(view, base + TILE_K_OFFSET),
  flags: view.getUint8(base + FLAGS_OFFSET),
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

const parseEntities = (view, kind, parseExtra = noExtra) => {
  const { offset, count, entrySize } = arrayOfKind(kind);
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
    pedestrians: parseEntities(view, KIND_PEDESTRIAN, parsePedestrianExtra),
    vehicles: parseEntities(view, KIND_VEHICLE),
    objects: parseEntities(view, KIND_OBJECT),
    weapons: parseEntities(view, KIND_WEAPON, parseWeaponExtra),
  };
};

export const mapFileName = (mapNumber) =>
  `MAP${String(mapNumber).padStart(MAP_NUMBER_DIGITS, "0")}.DAT`;
