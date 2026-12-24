import { TILE_HEIGHT, TILE_WIDTH } from "../../constants.js";
import { isInsideMap } from "../../entities/map-edit.js";
import { ALTITUDE_STEP, ROW_DEPTH_WEIGHT, TILE_STEP_X, TILE_STEP_Y } from "../constants.js";
import { buildEntityOffset } from "../entity-instances.js";

export const HIT_TILE = "tile";
export const HIT_ENTITY = "entity";

const OPAQUE = 1;
const ROWS_UNDER_A_POINT = TILE_HEIGHT / TILE_STEP_Y;
const NO_DEPTH = -Infinity;

/*
  One mask for each tile: 1 for an opaque pixel, row after row
*/
export const buildTileOpacity = (tiles) =>
  tiles.map((tilePixels) => Uint8Array.from(tilePixels, (pixel) => (pixel.transparent ? 0 : OPAQUE)));

// World y points up. The pixel grid has y down, like the tile images.
const toPixel = (worldPoint) => ({ x: Math.floor(worldPoint.x), y: Math.floor(-worldPoint.y) });

const isEven = (value) => value % 2 === 0;

/*
  Inverse of the projection of web/map-instances.js. On one level the tile images of a row (x + z) do not overlap,
  and an image is as high as 3 row steps: the point is inside the image of at most one tile of each of 3 rows.
  The diagonal (x - z) of that tile is the one of the two under the point that gives whole x and z.
*/
const listCandidates = (map, pixel, y) => {
  const lastDiagonal = Math.floor((pixel.x - map.zSize * TILE_STEP_X) / TILE_STEP_X);
  const lastRow = Math.floor((pixel.y + y * ALTITUDE_STEP) / TILE_STEP_Y);

  return Array.from({ length: ROWS_UNDER_A_POINT }, (_, index) => {
    const row = lastRow - index;
    const diagonal = isEven(lastDiagonal + row) ? lastDiagonal : lastDiagonal - 1;

    return { x: (row + diagonal) / 2, y, z: (row - diagonal) / 2 };
  });
};

const isOpaqueAt = (map, tileOpacity, tileNumber, { x, y, z }, pixel) => {
  const column = pixel.x - ((x - z) * TILE_STEP_X + map.zSize * TILE_STEP_X);
  const row = pixel.y - ((x + z) * TILE_STEP_Y - y * ALTITUDE_STEP);

  return tileOpacity[tileNumber][row * TILE_WIDTH + column] === OPAQUE;
};

const tileDepth = ({ x, y, z }) => (x + z) * ROW_DEPTH_WEIGHT + y;

const nearer = (best, candidate) => (best === null || tileDepth(candidate) > tileDepth(best) ? candidate : best);

const hitTile = (map, tileOpacity, position, pixel) => {
  if (!isInsideMap(map, position)) {
    return null;
  }

  const tileNumber = map.tilesData[position.x + position.z * map.xSize][position.y];

  return isOpaqueAt(map, tileOpacity, tileNumber, position, pixel) ? { ...position, tileNumber } : null;
};

/*
  Returns { x, y, z, tileNumber } of the frontmost tile, at or below maxLevel, that has an opaque pixel under the point
*/
export const pickTile = (map, tileOpacity, worldPoint, maxLevel) => {
  const pixel = toPixel(worldPoint);
  const lastLevel = Math.min(maxLevel, map.ySize - 1);
  let best = null;

  for (let y = 0; y <= lastLevel; y++) {
    listCandidates(map, pixel, y)
      .map((position) => hitTile(map, tileOpacity, position, pixel))
      .filter((tile) => tile !== null)
      .forEach((tile) => { best = nearer(best, tile); });
  }

  return best;
};

const isFrameOpaqueAt = (frame, left, top, pixel) => {
  const column = pixel.x - left;
  const row = pixel.y - top;
  const isInside = column >= 0 && column < frame.width && row >= 0 && row < frame.height;

  return isInside && !frame.pixels[row * frame.width + column].transparent;
};

/*
  Returns { entity, depth } of the frontmost entity whose frame has an opaque pixel under the point.
  The graphics card draws the later of two entities with the same depth key on top, so the later one wins here too.
*/
export const pickEntity = (entities, composedFrames, map, worldPoint) => {
  const pixel = toPixel(worldPoint);
  let best = null;

  entities.forEach((entity) => {
    const frame = composedFrames.get(entity.currentFrame);

    if (frame === undefined) {
      return;
    }

    const [left, top, depth] = buildEntityOffset(entity, frame, map);

    if (depth >= (best?.depth ?? NO_DEPTH) && isFrameOpaqueAt(frame, left, -top, pixel)) {
      best = { entity, depth };
    }
  });

  return best;
};

/*
  What is under the point: { kind: "tile", tile }, { kind: "entity", entity } or null. The larger depth key wins.
*/
export const pickAt = ({ map, tileOpacity, entities, composedFrames, maxLevel }, worldPoint) => {
  const tile = pickTile(map, tileOpacity, worldPoint, maxLevel);
  const entityHit = pickEntity(entities, composedFrames, map, worldPoint);

  if (entityHit !== null && (tile === null || entityHit.depth > tileDepth(tile))) {
    return { kind: HIT_ENTITY, entity: entityHit.entity };
  }

  return tile === null ? null : { kind: HIT_TILE, tile };
};
