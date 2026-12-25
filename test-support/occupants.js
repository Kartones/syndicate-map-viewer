import { armPedestrian, buildEmptyLevel, pedestrianAt, placeList, vehicleAt, weaponAt, writeUint16 } from "./game-level.js";

/*
  A level for the tests of the pedestrians inside a vehicle. The offsets are literals on purpose.
  Pedestrian 10 (offset 33696, link 922) on tile (3, 2), pedestrian 11 (33788, link 1014) on tile (4, 2),
  pedestrian 12 (33880, link 1106) on tile (5, 2) and pedestrian 13 (33972, link 1198) on tile (7, 2).
  Vehicle 1 (56370, link 23596) on tile (6, 4): a regular car (subtype 13) with the top speed 100.
  Each one is at the centre of its tile, at altitude 128. Each pedestrian stands: byte 10 = 4, status 0 and the
  speeds 32 at +85 and +86.
*/
export const SEAT_PEDESTRIAN_SLOTS = Object.freeze([10, 11, 12, 13]);

const PEDESTRIAN_COLUMNS = Object.freeze([3, 4, 5, 7]);
const PEDESTRIAN_TYPE = 1;
const VEHICLE_TYPE = 2;
const WEAPON_TYPE = 4;

export const buildSeatLevel = () => {
  const bytes = buildEmptyLevel();

  SEAT_PEDESTRIAN_SLOTS.forEach((slot, position) => {
    const offset = pedestrianAt(slot);

    placeList(bytes, PEDESTRIAN_COLUMNS[position], 2, [offset], [PEDESTRIAN_TYPE]);
    bytes[offset + 10] = 4;
    bytes[offset + 85] = 32;
    bytes[offset + 86] = 32;
  });

  placeList(bytes, 6, 4, [vehicleAt(1)], [VEHICLE_TYPE]);
  bytes[vehicleAt(1) + 10] = 4;
  bytes[vehicleAt(1) + 25] = 13;
  bytes[vehicleAt(1) + 40] = 100;

  return bytes;
};

/*
  Gives the pedestrian of the slot one carried weapon in the weapon slot: the weapon is before its owner in the
  list of the tile, at the position of the owner, with byte 10 = 5
*/
export const armSeatPedestrian = (bytes, slot, weaponSlot) => {
  const owner = pedestrianAt(slot);
  const weapon = weaponAt(weaponSlot);
  const column = PEDESTRIAN_COLUMNS[SEAT_PEDESTRIAN_SLOTS.indexOf(slot)];

  placeList(bytes, column, 2, [weapon, owner], [WEAPON_TYPE, PEDESTRIAN_TYPE]);
  bytes[weapon + 10] = 5;
  armPedestrian(bytes, owner, [weapon]);

  return bytes;
};

// Makes the pedestrian walk around: status 29, the next status 29, byte 11 = 16 and a current speed
export const makeWanderer = (bytes, slot) => {
  const offset = pedestrianAt(slot);

  bytes[offset + 11] = 16;
  bytes[offset + 25] = 29;
  bytes[offset + 88] = 29;
  bytes[offset + 84] = 21;

  return bytes;
};

// Gives the pedestrian a script that starts at the entry: +38 and +40 hold the byte offset of the entry
export const giveScriptStart = (bytes, slot, entry, status) => {
  const offset = pedestrianAt(slot);

  writeUint16(bytes, offset + 38, entry * 8);
  writeUint16(bytes, offset + 40, entry * 8);
  bytes[offset + 25] = status;
  bytes[offset + 88] = status;

  return bytes;
};
