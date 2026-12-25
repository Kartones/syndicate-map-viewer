/*
  The layout of a GAMExx.DAT file: where each array is, the fields of a slot and the fields that are links.
  The parser, the link checks and the edits of a level use this one description.
*/
export const GAME_FILE_BYTES = 116010;

export const KIND_PEDESTRIAN = "pedestrian";
export const KIND_VEHICLE = "vehicle";
export const KIND_OBJECT = "object";
export const KIND_WEAPON = "weapon";

// The four arrays of entities with a position, in file order
export const ENTITY_ARRAYS = Object.freeze([
  Object.freeze({ kind: KIND_PEDESTRIAN, offset: 32776, count: 256, entrySize: 92 }),
  Object.freeze({ kind: KIND_VEHICLE, offset: 56328, count: 64, entrySize: 42 }),
  Object.freeze({ kind: KIND_OBJECT, offset: 59016, count: 400, entrySize: 30 }),
  Object.freeze({ kind: KIND_WEAPON, offset: 71016, count: 512, entrySize: 36 }),
]);

export const arrayOfKind = (kind) => ENTITY_ARRAYS.find((array) => array.kind === kind);

// A link is a number of 2 bytes: a file offset minus LINK_BASE, with 0 for "no link"
export const LINK_BASE = 32774;
export const NO_LINK = 0;
export const LINK_SIZE = 2;

// The table of 128 x 128 links, one for each tile: the first entity of the list of that tile
export const TABLE_OFFSET = 6;
export const TABLE_SIDE = 128;

export const SCENARIOS = Object.freeze({ offset: 97128, count: 2048, entrySize: 8, linkOffset: 2 });
/*
  The libsyndicate documentation gives 10 objectives. In the 60 game files the entries 7, 8 and 9 hold other data,
  for example the bytes 1, 0, 2, 0 at the start of entry 8, which are not a type and a link. So the list has 7 entries.
*/
export const OBJECTIVES = Object.freeze({ offset: 113974, count: 7, entrySize: 14, linkOffset: 2 });

// Fields of a scenario entry. The next step is an offset in bytes from the start of the array, not a link.
export const SCENARIO_NEXT_OFFSET = 0;
export const SCENARIO_X_OFFSET = 4;
export const SCENARIO_Z_OFFSET = 5;
export const SCENARIO_LEVEL_OFFSET = 6;
export const SCENARIO_TYPE_OFFSET = 7;

// Fields of an objective
export const OBJECTIVE_TYPE_OFFSET = 0;
export const OBJECTIVE_POSITION_OFFSET = 4;

export const MAPINFOS_OFFSET = 113960;
export const MAPINFOS_SIZE = 10;
export const MAP_NUMBER_OFFSET = 0;

// Fields of each entity slot, as offsets from the start of the slot
export const NEXT_OFFSET = 0;
export const PREV_OFFSET = 2;
export const TILE_I_OFFSET = 4;
export const TILE_J_OFFSET = 6;
export const TILE_K_OFFSET = 8;
export const BASE_ANIM_OFFSET = 14;
export const CURRENT_FRAME_OFFSET = 16;
export const CURRENT_ANIM_OFFSET = 18;
export const HEALTH_OFFSET = 20;
export const TYPE_OFFSET = 24;
export const SUBTYPE_OFFSET = 25;
export const ORIENTATION_OFFSET = 26;
export const PEDESTRIAN_GROUP_OFFSET = 28;
export const PEDESTRIAN_SCRIPT_CURRENT_OFFSET = 38;
export const PEDESTRIAN_SCRIPT_START_OFFSET = 40;
export const PEDESTRIAN_FIRST_WEAPON_OFFSET = 58;
export const PEDESTRIAN_CURRENT_WEAPON_OFFSET = 68;
export const WEAPON_NEXT_OFFSET = 28;
export const WEAPON_PREVIOUS_OFFSET = 30;
export const WEAPON_OWNER_OFFSET = 32;

export const UNUSED_TYPE = 0;

// Entity coordinates: 256 units for one tile, 128 units for one altitude level
export const UNITS_PER_TILE = 256;
export const UNITS_PER_TILE_SHIFT = 8;
export const UNITS_PER_LEVEL = 128;

export const VEHICLE_LINK = "vehicle";
export const PASSENGER_LINK = "passenger";
export const OWNER_LINK = "owner";
export const FIRST_WEAPON_LINK = "equipment";
export const CURRENT_WEAPON_LINK = "current weapon";
export const NEXT_WEAPON_LINK = "next in inventory";
export const PREVIOUS_WEAPON_LINK = "previous in inventory";

/*
  The fields of an entity that hold a link to a different entity, as [offset in the slot, name].
  The names come from the libsyndicate documentation. "link 34", "link 42" and "link 32" have no name there:
  in the game files they are 0 or the offset of a slot, so they are links too.
*/
export const LINK_FIELDS = Object.freeze({
  [KIND_PEDESTRIAN]: [
    [22, "last enemy"],
    [32, "persuader"],
    [34, "link 34"],
    [36, VEHICLE_LINK],
    [42, "link 42"],
    [44, "target vehicle"],
    [PEDESTRIAN_FIRST_WEAPON_OFFSET, FIRST_WEAPON_LINK],
    [PEDESTRIAN_CURRENT_WEAPON_OFFSET, CURRENT_WEAPON_LINK],
  ],
  [KIND_VEHICLE]: [[22, "last enemy"], [28, PASSENGER_LINK], [32, "link 32"]],
  [KIND_OBJECT]: [[22, "link 22"]],
  [KIND_WEAPON]: [
    [22, "link 22"],
    [WEAPON_NEXT_OFFSET, NEXT_WEAPON_LINK],
    [WEAPON_PREVIOUS_OFFSET, PREVIOUS_WEAPON_LINK],
    [WEAPON_OWNER_OFFSET, OWNER_LINK],
  ],
});

/*
  Fields of a pedestrian that hold its script, from the libsyndicate documentation: the two scenario offsets (+38, +40)
  and two of the three "go to" fields (+46, +50). Each one is 0 in all the 5930 pedestrians of the game files that
  have no link and no scenario. The third "go to" field (+48) is not 0 in 600 of them, so a clone keeps its value.
*/
export const PEDESTRIAN_SCRIPT_FIELDS = Object.freeze([
  PEDESTRIAN_SCRIPT_CURRENT_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  46,
  50,
]);
