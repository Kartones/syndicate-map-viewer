import { ALTITUDE_STEP, ENTITY_ANCHOR_X, TILE_STEP_X, TILE_STEP_Y } from "./constants.js";
import { planePointAt } from "./projection.js";

// The foot of a ground tile is one altitude step below its top face
const LOWEST_PLANE = -1;

// A plane that is 2 levels higher holds the same point of the screen one column and one row further
const LEVELS_PER_COLUMN = 2;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/*
  The level whose plane holds the point inside the map, or the level that comes nearest to that
*/
const findPlane = (map, ground) => {
  const lowest = -Math.min(ground.x, ground.z) * LEVELS_PER_COLUMN;
  const highest = Math.min(map.xSize - ground.x, map.zSize - ground.z) * LEVELS_PER_COLUMN;

  return clamp(clamp(0, lowest, highest), LOWEST_PLANE, map.ySize - 1);
};

const toWorld = (map, { x, z }, level) => ({
  x: (x - z + map.zSize) * TILE_STEP_X + ENTITY_ANCHOR_X,
  y: level * ALTITUDE_STEP - (x + z) * TILE_STEP_Y,
});

/*
  Moves the view so that its centre is on the map: on the diamond of the ground or of a level above it. The rectangle
  around the diamond is not enough, because its corners are empty.
*/
export const clampViewToMap = (view, map) => {
  const level = findPlane(map, planePointAt(map, view, 0));
  const { x, z } = planePointAt(map, view, level);
  const inside = { x: clamp(x, 0, map.xSize), z: clamp(z, 0, map.zSize) };

  return inside.x === x && inside.z === z ? view : { ...view, ...toWorld(map, inside, level) };
};
