import { entityDepth, projectEntity } from "./projection.js";

export const buildEntityInstances = (entities, composedFrames, atlasRects, map) => {
  const drawable = entities.filter((entity) => composedFrames.has(entity.currentFrame));
  const offsets = drawable.flatMap((entity) => projectEntity(entity, composedFrames.get(entity.currentFrame), map));
  const rects = drawable.flatMap((entity) => {
    const { x, y, width, height } = atlasRects.get(entity.currentFrame);

    return [x, y, width, height];
  });

  return {
    count: drawable.length,
    offsets: new Float32Array(offsets),
    rects: new Float32Array(rects),
    maxDepth: drawable.reduce((maxDepth, entity) => Math.max(maxDepth, entityDepth(entity)), 0),
  };
};
