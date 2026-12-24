import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
} from "three";

import { OFFSET_ITEM_SIZE, RECT_ITEM_SIZE } from "./constants.js";

// Unit quad with its origin at the top left corner, y pointing up, and uv (0, 0) at the top left
const QUAD_POSITIONS = new Float32Array([0, 0, 0, 1, 0, 0, 1, -1, 0, 0, -1, 0]);
const QUAD_UVS = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
const QUAD_INDEXES = [0, 3, 2, 0, 2, 1];
const POSITION_ITEM_SIZE = 3;
const UV_ITEM_SIZE = 2;

export const createQuadGeometry = (instances) => {
  const geometry = new InstancedBufferGeometry();

  geometry.setIndex(QUAD_INDEXES);
  geometry.setAttribute("position", new BufferAttribute(QUAD_POSITIONS, POSITION_ITEM_SIZE));
  geometry.setAttribute("uv", new BufferAttribute(QUAD_UVS, UV_ITEM_SIZE));
  geometry.setAttribute("instanceOffset", new InstancedBufferAttribute(instances.offsets, OFFSET_ITEM_SIZE));
  geometry.setAttribute("instanceRect", new InstancedBufferAttribute(instances.rects, RECT_ITEM_SIZE));
  geometry.instanceCount = instances.count;

  return geometry;
};
