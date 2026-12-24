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

const projectAnchor = (entity, map) => {
  const tilesX = entity.tileI / ENTITY_UNITS_PER_TILE;
  const tilesZ = entity.tileJ / ENTITY_UNITS_PER_TILE;
  const levels = entity.tileK / ENTITY_UNITS_PER_LEVEL;

  return {
    x: (tilesX - tilesZ) * TILE_STEP_X + map.zSize * TILE_STEP_X + ENTITY_ANCHOR_X,
    y: (tilesX + tilesZ) * TILE_STEP_Y - levels * ALTITUDE_STEP + ENTITY_ANCHOR_Y,
  };
};

const computeDepth = (entity) => {
  const tileX = Math.floor(entity.tileI / ENTITY_UNITS_PER_TILE);
  const tileZ = Math.floor(entity.tileJ / ENTITY_UNITS_PER_TILE);
  const level = Math.floor(entity.tileK / ENTITY_UNITS_PER_LEVEL);

  return (tileX + tileZ) * ROW_DEPTH_WEIGHT + level + ENTITY_DEPTH_BIAS;
};

/*
  Quad top-left = anchor + frame origin, in whole source pixels, with y pointing up like the tile instances
*/
export const buildEntityOffset = (entity, frame, map) => {
  const anchor = projectAnchor(entity, map);

  return [
    Math.floor(anchor.x) + frame.originX,
    -(Math.floor(anchor.y) + frame.originY),
    computeDepth(entity),
  ];
};

export const buildEntityInstances = (entities, composedFrames, atlasRects, map) => {
  const drawable = entities.filter((entity) => composedFrames.has(entity.currentFrame));
  const offsets = drawable.flatMap((entity) => buildEntityOffset(entity, composedFrames.get(entity.currentFrame), map));
  const rects = drawable.flatMap((entity) => {
    const { x, y, width, height } = atlasRects.get(entity.currentFrame);

    return [x, y, width, height];
  });

  return {
    count: drawable.length,
    offsets: new Float32Array(offsets),
    rects: new Float32Array(rects),
    maxDepth: drawable.reduce((maxDepth, entity) => Math.max(maxDepth, computeDepth(entity)), 0),
  };
};
