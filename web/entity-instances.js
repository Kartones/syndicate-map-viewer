import { entityDepth, projectEntity } from "./projection.js";

const currentFrameOf = (entity) => entity.currentFrame;

/*
  frameOf(entity) names the frame to draw for an entity: its current frame, or a frame of its animation
*/
export const buildEntityInstances = (entities, composedFrames, atlasRects, map, frameOf = currentFrameOf) => {
  const drawable = entities.filter((entity) => composedFrames.has(frameOf(entity)));
  const offsets = drawable.flatMap((entity) => projectEntity(entity, composedFrames.get(frameOf(entity)), map));
  const rects = drawable.flatMap((entity) => {
    const { x, y, width, height } = atlasRects.get(frameOf(entity));

    return [x, y, width, height];
  });

  return {
    count: drawable.length,
    offsets: new Float32Array(offsets),
    rects: new Float32Array(rects),
    maxDepth: drawable.reduce((maxDepth, entity) => Math.max(maxDepth, entityDepth(entity)), 0),
  };
};
