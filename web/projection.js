import { TILE_HEIGHT } from "../constants.js";
import {
  ALTITUDE_STEP,
  ENTITY_ANCHOR_X,
  ENTITY_ANCHOR_Y,
  ENTITY_DEPTH_BIAS,
  ENTITY_UNITS_PER_LEVEL,
  ENTITY_UNITS_PER_TILE,
  ROW_DEPTH_WEIGHT,
  TILE_STEP_X,
  TILE_STEP_Y,
} from "./constants.js";

/*
  The isometric projection of the viewer and its inverse, in one place.
  The world has one unit for each source pixel, with x to the right and y up. A tile image and an entity frame are
  placed by their top left corner. The depth key is explained next to ROW_DEPTH_WEIGHT.
*/

const ROWS_UNDER_A_POINT = TILE_HEIGHT / TILE_STEP_Y;
const UNITS_PER_PIXEL_X = ENTITY_UNITS_PER_TILE / TILE_STEP_X;
const UNITS_PER_PIXEL_Y = ENTITY_UNITS_PER_TILE / TILE_STEP_Y;

export const tileDepth = ({ x, y, z }) => (x + z) * ROW_DEPTH_WEIGHT + y;

/*
  Same projection as exporters/map-exporter.js, but with y pointing up: [left, top, depth key]
*/
export const projectTile = (map, x, y, z) => [
  (x - z) * TILE_STEP_X + map.zSize * TILE_STEP_X,
  y * ALTITUDE_STEP - (x + z) * TILE_STEP_Y,
  (x + z) * ROW_DEPTH_WEIGHT + y,
];

const projectAnchor = (entity, map) => {
  const tilesX = entity.tileI / ENTITY_UNITS_PER_TILE;
  const tilesZ = entity.tileJ / ENTITY_UNITS_PER_TILE;
  const levels = entity.tileK / ENTITY_UNITS_PER_LEVEL;

  return {
    x: (tilesX - tilesZ) * TILE_STEP_X + map.zSize * TILE_STEP_X + ENTITY_ANCHOR_X,
    y: (tilesX + tilesZ) * TILE_STEP_Y - levels * ALTITUDE_STEP + ENTITY_ANCHOR_Y,
  };
};

/*
  The world point of a position { tileI, tileJ, tileK } in entity units, in whole source pixels with y up:
  the anchor of an entity at that position
*/
export const projectPosition = (position, map) => {
  const anchor = projectAnchor(position, map);

  return { x: Math.floor(anchor.x), y: -Math.floor(anchor.y) };
};

export const entityDepth = (entity) => {
  const tileX = Math.floor(entity.tileI / ENTITY_UNITS_PER_TILE);
  const tileZ = Math.floor(entity.tileJ / ENTITY_UNITS_PER_TILE);
  const level = Math.floor(entity.tileK / ENTITY_UNITS_PER_LEVEL);

  return (tileX + tileZ) * ROW_DEPTH_WEIGHT + level + ENTITY_DEPTH_BIAS;
};

/*
  The quad of the frame of an entity: [left, top, depth key]. Top left = anchor + frame origin, in whole source pixels.
*/
export const projectEntity = (entity, frame, map) => {
  const anchor = projectAnchor(entity, map);

  return [
    Math.floor(anchor.x) + frame.originX,
    -(Math.floor(anchor.y) + frame.originY),
    entityDepth(entity),
  ];
};

// The pixel grid has y down, like the tile images
export const toPixel = (worldPoint) => ({ x: Math.floor(worldPoint.x), y: Math.floor(-worldPoint.y) });

const isEven = (value) => value % 2 === 0;

/*
  Inverse of projectTile. On one level the tile images of a row (x + z) do not overlap, and an image is as high as
  3 row steps: the pixel is inside the image of at most one tile of each of 3 rows. The diagonal (x - z) of that tile
  is the one of the two under the pixel that gives whole x and z. Returns the 3 positions { x, y, z }, which can be
  outside the map.
*/
export const listTilesAtPixel = (map, pixel, y) => {
  const lastDiagonal = Math.floor((pixel.x - map.zSize * TILE_STEP_X) / TILE_STEP_X);
  const lastRow = Math.floor((pixel.y + y * ALTITUDE_STEP) / TILE_STEP_Y);

  return Array.from({ length: ROWS_UNDER_A_POINT }, (_, index) => {
    const row = lastRow - index;
    const diagonal = isEven(lastDiagonal + row) ? lastDiagonal : lastDiagonal - 1;

    return { x: (row + diagonal) / 2, y, z: (row - diagonal) / 2 };
  });
};

/*
  The pixel of the image of the tile at { x, y, z } that is under a pixel of the world: { column, row }
*/
export const toTileImagePixel = (map, { x, y, z }, pixel) => ({
  column: pixel.x - ((x - z) * TILE_STEP_X + map.zSize * TILE_STEP_X),
  row: pixel.y - ((x + z) * TILE_STEP_Y - y * ALTITUDE_STEP),
});

/*
  Inverse of the entity projection for a move at a constant altitude:
  screen x = (tileI - tileJ) / 8 and screen y = (tileI + tileJ) / 16, with y down.
  worldDelta is in source pixels with y up. Returns the offsets of tileI and tileJ in whole units.
*/
export const toEntityOffset = (worldDelta) => {
  const alongX = worldDelta.x * UNITS_PER_PIXEL_X;
  const alongY = -worldDelta.y * UNITS_PER_PIXEL_Y;

  // + 0 turns the -0 of Math.round into 0
  return { tileI: Math.round((alongY + alongX) / 2) + 0, tileJ: Math.round((alongY - alongX) / 2) + 0 };
};

/*
  The point { x, z } of the plane of the top faces of one level that is at the world point, in columns with a
  fraction
*/
export const planePointAt = (map, worldPoint, level) => {
  const diagonal = (worldPoint.x - map.zSize * TILE_STEP_X - ENTITY_ANCHOR_X) / TILE_STEP_X;
  const row = (-worldPoint.y + level * ALTITUDE_STEP) / TILE_STEP_Y;

  return { x: (row + diagonal) / 2, z: (row - diagonal) / 2 };
};

/*
  Inverse of the tile projection on the plane of the top faces of one level: the column { x, z } whose top face
  holds the world point. The top face of a tile is the diamond in the upper 32 rows of its image.
  The column can be outside the map.
*/
export const columnAtPlane = (map, worldPoint, level) => {
  const { x, z } = planePointAt(map, worldPoint, level);

  return { x: Math.floor(x), z: Math.floor(z) };
};
