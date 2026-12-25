import { KIND_OBJECT, KIND_VEHICLE, KIND_WEAPON, PEDESTRIAN_GROUP_AGENT } from "./game-layout.js";
import { VEHICLE_FAMILIES } from "./game-vehicles.js";
import { WEAPON_SUBTYPE_NAMES } from "./game-weapon-types.js";

/*
  The names of the values of some fields of a level file, from doc/level-file-research.md. A name from the code of
  the game stands alone. A name from an external source names the source. No name was tested in the game.
*/
const SOURCE_FREESYND = "FreeSynd";
const NOT_KNOWN = "not known";

/*
  The subtypes of a vehicle come in families of four states (game-vehicles.js): two normal states, a state where
  the vehicle burns and a wreck. The names of the families come from FreeSynd.
*/
const VEHICLE_STATES = Object.freeze(["", "", ", burning", ", wreck"]);

const toVehicleNames = ({ firstSubtype, name }) => VEHICLE_STATES.map((state, position) => [firstSubtype + position, `${name}${state}`]);

const VEHICLE_SUBTYPE_NAMES = Object.freeze(Object.fromEntries(VEHICLE_FAMILIES.flatMap(toVehicleNames)));

const LIGHT_WINDOW = "building window with a light that goes on and off";

// The code of the game has one handler for each subtype of an object
const OBJECT_SUBTYPE_NAMES = Object.freeze({
  1: "phone booth",
  2: "phone booth, on fire",
  3: "phone booth, wreck",
  5: "traffic light, phase 1",
  6: "traffic light, phase 2",
  7: "traffic light, phase 3",
  8: "traffic light, phase 4",
  10: "neon sign",
  12: "door, closed",
  13: "door, opens",
  14: "door, open",
  15: "door, closes",
  18: "window, style 1",
  19: "window, style 2",
  20: "window that breaks",
  21: "broken window",
  22: "tree",
  23: "tree, on fire",
  24: "tree, burnt",
  25: "trash bin",
  26: "mail box",
  27: "mail box after a hit",
  31: "advertisement on a wall",
  32: LIGHT_WINDOW,
  33: LIGHT_WINDOW,
  34: LIGHT_WINDOW,
  35: LIGHT_WINDOW,
  36: LIGHT_WINDOW,
  37: "building window with a light, in the phase that the game does not draw",
  38: "gate for vehicles, closed",
  39: "gate for vehicles, opens",
  40: "gate for vehicles, open",
  41: "gate for vehicles, closes",
});

// The object subtypes of the game files whose handler is not understood
const UNNAMED_OBJECT_SUBTYPES = Object.freeze([11, 17, 28]);

// The names of a kind and their source, or null for names from the code of the game
const SUBTYPE_TABLES = Object.freeze({
  [KIND_VEHICLE]: Object.freeze({ names: VEHICLE_SUBTYPE_NAMES, source: SOURCE_FREESYND, unnamed: [] }),
  [KIND_OBJECT]: Object.freeze({ names: OBJECT_SUBTYPE_NAMES, source: null, unnamed: UNNAMED_OBJECT_SUBTYPES }),
  [KIND_WEAPON]: Object.freeze({ names: WEAPON_SUBTYPE_NAMES, source: null, unnamed: [] }),
});
const NO_TABLE = Object.freeze({ names: {}, source: null, unnamed: [] });

const GROUP_TABLE = Object.freeze({
  names: Object.freeze({ 1: "civilian", 4: "police", 8: "guard", 16: "criminal" }),
  source: SOURCE_FREESYND,
  unnamed: [],
});

// The bits of byte 10 and of byte 11 of a pedestrian slot, as [bit, name]
const PEDESTRIAN_FLAGS_10 = Object.freeze([[1, "in a vehicle or a dead body"], [4, "in the list of a tile"], [8, "hidden or busy"]]);
const PEDESTRIAN_FLAGS_11 = Object.freeze([[1, "dead"], [16, "walks around by default"]]);

// The bits of the setup byte at offset 114088: the kinds of pedestrians that the computer agents shoot at
const TARGET_BITS = Object.freeze([
  [1, "police"],
  [2, "agents of the human player"],
  [4, "agents of other computer players"],
  [16, "civilians"],
  [32, "guards"],
  [64, "criminals"],
]);

// The game does not read these bits of the target byte
const UNREAD_TARGET_BITS = 8 | 128;
const BYTE_BITS = Object.freeze([1, 2, 4, 8, 16, 32, 64, 128]);
const NO_FLAG = "no flag";
const NO_TARGET = "no target";

const withSource = (name, source) => (source === null ? name : `${name}, ${source}`);

const describeValue = (value, { names, source, unnamed }) => {
  if (value in names) {
    return `${value} (${withSource(names[value], source)})`;
  }

  return unnamed.includes(value) ? `${value} (${NOT_KNOWN})` : String(value);
};

const nameOfBit = (bit, names) => names.find(([named]) => named === bit)?.[1] ?? `bit ${bit} ${NOT_KNOWN}`;

/*
  A byte of flags as a text, for example "5 (in a vehicle or a dead body, in the list of a tile)". names is
  [[bit, name]], none is the text for a byte with no bit, and the bits of unread are not named.
*/
const describeBits = (value, names, none, unread = 0) => {
  const parts = BYTE_BITS.filter((bit) => (value & ~unread & bit) !== 0).map((bit) => nameOfBit(bit, names));

  return `${value} (${parts.length === 0 ? none : parts.join(", ")})`;
};

/*
  The subtype of an entity as a text, for example "13 (regular car, FreeSynd)". A vehicle, an object and a weapon
  have names. The names of the weapons come from the table of the game program.
*/
export const describeSubtype = (kind, subtype) => describeValue(subtype, SUBTYPE_TABLES[kind] ?? NO_TABLE);

// The code of the game treats group 2 as the agents. The other names come from FreeSynd.
export const describeGroup = (group) => (group === PEDESTRIAN_GROUP_AGENT ? `${group} (agent)` : describeValue(group, GROUP_TABLE));

// The meaning of each bit comes from the code of the game
export const describePedestrianFlags10 = (flags) => describeBits(flags, PEDESTRIAN_FLAGS_10, NO_FLAG);

export const describePedestrianFlags11 = (flags) => describeBits(flags, PEDESTRIAN_FLAGS_11, NO_FLAG);

export const describeTargets = (bits) => describeBits(bits, TARGET_BITS, NO_TARGET, UNREAD_TARGET_BITS);
