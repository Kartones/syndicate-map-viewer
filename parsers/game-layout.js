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
  The game code reads 8 objectives of 14 bytes: a status of 4 bytes, the type, the link and the position
  (see doc/level-file-research.md). The libsyndicate documentation gives 10 entries that start with the type,
  4 bytes later. The setup of the computer players follows the 8 entries.
*/
export const OBJECTIVES = Object.freeze({ offset: 113970, count: 8, entrySize: 14, linkOffset: 6 });

// Fields of a scenario entry. The next step is an offset in bytes from the start of the array, not a link.
export const SCENARIO_NEXT_OFFSET = 0;
export const SCENARIO_X_OFFSET = 4;
export const SCENARIO_Z_OFFSET = 5;
export const SCENARIO_LEVEL_OFFSET = 6;
export const SCENARIO_TYPE_OFFSET = 7;

/*
  The step types of the game code that read no entity from the link field. The type 5 holds a count there, and some
  entries of the type 3 hold an old number.
*/
export const SCENARIO_TYPES_WITHOUT_LINK = Object.freeze([1, 3, 5, 7, 8, 9, 10, 11]);

// The zone of a step of type 8, from the code of the game: its size in tiles from the tile of the step
export const ZONE_TILES_X = 5;
export const ZONE_TILES_Z = 7;

// Fields of an objective. The game sets the status to 1 when the objective is complete.
export const OBJECTIVE_STATUS_OFFSET = 0;
export const OBJECTIVE_TYPE_OFFSET = 4;
export const OBJECTIVE_POSITION_OFFSET = 8;

export const MAPINFOS_OFFSET = 113960;
export const MAPINFOS_SIZE = 10;
export const MAP_NUMBER_OFFSET = 0;

// The limits of the view position: minimum x, minimum y, maximum x and maximum y, 2 bytes each
export const VIEW_LIMITS_OFFSET = 2;

// The setup of the computer players: 8 bytes after the objectives, with the use that the code of the game shows
export const PLAYER_SETUP_OFFSET = 114082;
export const SETUP_PLAYERS_OFFSET = 0;
export const SETUP_AGENTS_OFFSET = 1;
export const SETUP_DECISION_TURNS_OFFSET = 2;
export const SETUP_BODY_MODIFICATIONS_OFFSET = 3;
export const SETUP_TIME_BOMB_OFFSET = 4;
export const SETUP_PERSUADERTRON_OFFSET = 5;
export const SETUP_TARGETS_OFFSET = 6;
export const SETUP_WEAPON_OFFSET = 7;

// The task records of the computer players. The last record ends at the end of the file.
export const TASKS = Object.freeze({ offset: 114090, count: 128, entrySize: 15 });
export const TASK_NEXT_OFFSET = 0;
export const TASK_PREVIOUS_OFFSET = 2;
export const TASK_COUNT_OFFSET = 4;
export const TASK_PLAYER_OFFSET = 5;
export const TASK_FLAGS_OFFSET = 6;
export const TASK_KIND_OFFSET = 7;
export const TASK_SECOND_KIND_OFFSET = 8;
export const TASK_A_OFFSET = 9;
export const TASK_B_OFFSET = 11;
export const TASK_C_OFFSET = 13;
export const TASK_UNUSED_FLAG = 64;

// The game never takes a record of player 0, the human player: such a record is free
export const TASK_FREE_PLAYER = 0;

/*
  The orders whose number a is a link to an entity, as [kind, second kind]. The game reads the second kind only for
  kind 1, so null stands for each second kind. Each of the 17 such records of the game files names a slot in use.
*/
export const TASK_ENTITY_ORDERS = Object.freeze([
  Object.freeze([1, 4]),
  Object.freeze([1, 9]),
  Object.freeze([8, null]),
  Object.freeze([9, null]),
  Object.freeze([10, null]),
]);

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
/*
  The bytes 10 and 11 of each entity are one word of flags, with the same meaning for each kind. With
  FLAG_NOT_DRAWN the game does not draw the entity: a driver, a passenger, a carried weapon. With FLAG_NOT_ACTIVE
  the entity is dead, destroyed or a passenger.
*/
export const FLAGS_OFFSET = 10;
export const FLAG_NOT_DRAWN = 1;
export const FLAG_NOT_ACTIVE = 8;
export const PEDESTRIAN_FLAGS_10_OFFSET = FLAGS_OFFSET;
export const PEDESTRIAN_FLAGS_11_OFFSET = 11;
// The byte of the subtype holds the status of a pedestrian, and byte 88 the status that comes next
export const PEDESTRIAN_STATUS_OFFSET = SUBTYPE_OFFSET;
export const PEDESTRIAN_NEXT_STATUS_OFFSET = 88;
export const PEDESTRIAN_GROUP_OFFSET = 28;
export const PEDESTRIAN_SCRIPT_CURRENT_OFFSET = 38;
export const PEDESTRIAN_SCRIPT_START_OFFSET = 40;
export const PEDESTRIAN_FIRST_WEAPON_OFFSET = 58;
export const PEDESTRIAN_CURRENT_WEAPON_OFFSET = 68;
// A car of a train names the vehicle in front of it: the game puts the car at the position of that vehicle plus a distance
export const VEHICLE_FOLLOWS_OFFSET = 32;
export const WEAPON_NEXT_OFFSET = 28;
export const WEAPON_PREVIOUS_OFFSET = 30;
export const WEAPON_OWNER_OFFSET = 32;

export const UNUSED_TYPE = 0;

// The code of the game treats the pedestrians of group 2 as agents. The player of a pedestrian is its slot divided by 8.
export const PEDESTRIAN_GROUP_AGENT = 2;
export const PEDESTRIAN_SLOTS_PER_PLAYER = 8;
export const MAX_PLAYERS = 8;
export const LAST_PLAYER_SLOT = PEDESTRIAN_SLOTS_PER_PLAYER * MAX_PLAYERS - 1;

/*
  The game moves an entity outside these columns and rows to the other side of the map (see "Limits from the code"
  in doc/level-file-research.md), so the border columns and rows of the map are not for entities
*/
export const FIRST_ENTITY_COLUMN = 1;
export const LAST_ENTITY_COLUMN = 126;
export const FIRST_ENTITY_ROW = 1;
export const LAST_ENTITY_ROW = 94;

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
  [KIND_VEHICLE]: [[22, "last enemy"], [28, PASSENGER_LINK], [VEHICLE_FOLLOWS_OFFSET, "link 32"]],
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
