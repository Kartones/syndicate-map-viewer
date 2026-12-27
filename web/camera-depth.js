const CAMERA_NEAR = 0.5;
const DISTANCE_TO_NEAREST = 1;
const DISTANCE_BEHIND_FARTHEST = 1;

/*
  The position and the planes of the camera as { z, near, far }, from the largest depth key of each layer. The quads
  use z = depth key, from 0 up. The camera is one unit in front of the nearest quad.
*/
export const toCameraDepth = (maxDepths) => {
  const z = Math.max(...maxDepths) + DISTANCE_TO_NEAREST;

  return { z, near: CAMERA_NEAR, far: z + DISTANCE_BEHIND_FARTHEST };
};
