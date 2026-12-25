import { SUBTILE_HEIGHT, SUBTILE_WIDTH } from "../constants.js";

export const TILES_FILE_NAME = "HBLK01.DAT";
export const TILE_TYPES_FILE_NAME = "COL01.DAT";
export const SPRITE_DAT_FILE_NAME = "HSPR-0.DAT";
export const SPRITE_TAB_FILE_NAME = "HSPR-0.TAB";
export const SPRITE_FRAMES_FILE_NAME = "HFRA-0.ANI";
export const SPRITE_ELEMENTS_FILE_NAME = "HELE-0.ANI";
export const SPRITE_ANIMS_FILE_NAME = "HSTA-0.ANI";

export const ATLAS_COLUMNS = 16;
export const ATLAS_ROWS = 16;
export const BYTES_PER_TEXEL = 4;
export const SPRITE_ATLAS_MAX_WIDTH = 1024;

export const OFFSET_ITEM_SIZE = 3;
export const RECT_ITEM_SIZE = 4;

// Isometric projection, in source pixels per tile step (same as exporters/map-exporter.js)
export const TILE_STEP_X = SUBTILE_WIDTH;
export const TILE_STEP_Y = SUBTILE_HEIGHT;
export const ALTITUDE_STEP = SUBTILE_HEIGHT;

/*
  Depth key of a tile: (x + z) * ROW_DEPTH_WEIGHT + y, larger is nearer to the camera.
  It must give the exporter paint order (row = x + z first, then level y) for every pair of tiles that overlap on screen.
  Two 64x48 tile images overlap only when their rows differ by rowDelta <= 2 and their screen y differs by
  16 * |rowDelta - levelDelta| < 48. So for rowDelta >= 1 the nearer row has levelDelta >= rowDelta - 2, and
  1.5 * rowDelta + levelDelta >= 2.5 * rowDelta - 2 > 0: the nearer row stays in front. Same row tiles overlap only
  inside one column, where the level decides. The weight below 2 leaves room for the entities: an entity at level ty uses
  ENTITY_DEPTH_BIAS to be in front of its floor (level ty - 1) and the floor of the next row (1.5 - 1 < 0.75), and behind
  level ty + 1 of its column and level ty of the next row (0.75 < 1).
*/
export const ROW_DEPTH_WEIGHT = 1.5;
export const ENTITY_DEPTH_BIAS = 0.75;

// Entity coordinates: 256 units per tile for I (map x) and J (map z), 128 units per altitude level for K
export const ENTITY_UNITS_PER_TILE = 256;
export const ENTITY_UNITS_PER_LEVEL = 128;
// The step of an arrow key for the selected entity, in entity units
export const ENTITY_NUDGE_STEP = 32;
export const ENTITY_ANCHOR_X = SUBTILE_WIDTH;
export const ENTITY_ANCHOR_Y = 16;

export const ZOOM_LEVELS = Object.freeze([0.125, 0.25, 0.5, 1, 2, 4, 8]);
