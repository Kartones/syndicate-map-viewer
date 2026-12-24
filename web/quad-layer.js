import { BufferGeometry, Mesh } from "three";

import { createQuadGeometry } from "./quad-geometry.js";
import { createAtlasTexture, createQuadMaterial } from "./quad-material.js";

/*
  A set of instanced quads that sample one atlas. Tiles and entities are one layer each.
*/
export const createQuadLayer = () => {
  const material = createQuadMaterial();
  const mesh = new Mesh(new BufferGeometry(), material);
  let maxDepth = 0;

  // Instances are placed in the vertex shader, so the bounding volume of the single quad is wrong
  mesh.frustumCulled = false;
  mesh.visible = false;

  const setAtlas = (atlas) => {
    material.uniforms.atlas.value?.dispose();
    material.uniforms.atlas.value = createAtlasTexture(atlas);
    material.uniforms.atlasSize.value.set(atlas.width, atlas.height);
  };

  const setInstances = (instances) => {
    mesh.geometry.dispose();
    mesh.geometry = createQuadGeometry(instances);
    mesh.visible = instances.count > 0;
    maxDepth = instances.maxDepth;
  };

  return { mesh, setAtlas, setInstances, getMaxDepth: () => maxDepth };
};
