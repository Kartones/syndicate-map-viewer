import { BufferGeometry, Mesh } from "three";

import { createQuadGeometry } from "./quad-geometry.js";
import { createQuadMaterial } from "./quad-material.js";

/*
  A set of instanced quads that sample one atlas. Tiles and entities are one layer each. The layers of one atlas share
  its texture, so a layer does not own or dispose it.
*/
export const createQuadLayer = (material = createQuadMaterial()) => {
  const mesh = new Mesh(new BufferGeometry(), material);
  let maxDepth = 0;

  // Instances are placed in the vertex shader, so the bounding volume of the single quad is wrong
  mesh.frustumCulled = false;
  mesh.visible = false;

  const setTexture = (texture) => {
    material.uniforms.atlas.value = texture;
    material.uniforms.atlasSize.value.set(texture.image.width, texture.image.height);
  };

  const setInstances = (instances) => {
    mesh.geometry.dispose();
    mesh.geometry = createQuadGeometry(instances);
    mesh.visible = instances.count > 0;
    maxDepth = instances.maxDepth;
  };

  return { mesh, setTexture, setInstances, getMaxDepth: () => maxDepth };
};
