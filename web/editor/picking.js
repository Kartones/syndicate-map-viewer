import { TILE_WIDTH } from "../../constants.js";
import { isInsideMap } from "../../entities/map-edit.js";
import { listTilesAtPixel, projectEntity, tileDepth, toPixel, toTileImagePixel } from "../projection.js";

export const HIT_TILE = "tile";
export const HIT_ENTITY = "entity";
export const HIT_STEP = "step";
export const HIT_MARKER = "marker";

const OPAQUE = 1;
const NO_DEPTH = -Infinity;

/*
  One mask for each tile: 1 for an opaque pixel, row after row
*/
export const buildTileOpacity = (tiles) =>
  tiles.map((tilePixels) => Uint8Array.from(tilePixels, (pixel) => (pixel.transparent ? 0 : OPAQUE)));

const isOpaqueAt = (map, tileOpacity, tileNumber, position, pixel) => {
  const { column, row } = toTileImagePixel(map, position, pixel);

  return tileOpacity[tileNumber][row * TILE_WIDTH + column] === OPAQUE;
};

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
    listTilesAtPixel(map, pixel, y)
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

    const [left, top, depth] = projectEntity(entity, frame, map);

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
