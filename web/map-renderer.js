import { OrthographicCamera, Scene, Vector2, WebGLRenderer } from "three";

import { assertAtlasFits } from "./atlas-size.js";
import { toCameraDepth } from "./camera-depth.js";
import { createOverlayLayer } from "./overlay-layer.js";
import { createQuadLayer } from "./quad-layer.js";
import {
  createAtlasTexture,
  createGhostMaterial,
  createHighlightMaterial,
  createRoadMaterial,
  createWalkableMaterial,
} from "./quad-material.js";
import { snapViewToPixels } from "./view-state.js";

const BACKGROUND_COLOR = 0x000000;
const WALKABLE_RENDER_ORDER = 1;
const HIGHLIGHT_RENDER_ORDER = 2;

const snapView = (renderer, view) => {
  const bufferSize = renderer.getDrawingBufferSize(new Vector2());

  return snapViewToPixels(view, { width: bufferSize.x, height: bufferSize.y }, view.zoom * renderer.getPixelRatio());
};

const updateCameraFrustum = (camera, renderer, view) => {
  const bufferSize = renderer.getDrawingBufferSize(new Vector2());
  const pixelRatio = renderer.getPixelRatio();
  const snappedView = snapView(renderer, view);

  camera.right = bufferSize.x / pixelRatio / 2;
  camera.left = -camera.right;
  camera.top = bufferSize.y / pixelRatio / 2;
  camera.bottom = -camera.top;
  camera.zoom = view.zoom;
  camera.position.x = snappedView.x;
  camera.position.y = snappedView.y;
};

const updateCameraDepth = (camera, layers) => {
  const { z, near, far } = toCameraDepth(layers.map((layer) => layer.getMaxDepth()));

  camera.position.z = z;
  camera.near = near;
  camera.far = far;
};

/*
  Returns a function that shows an atlas on all the given layers with one texture, and disposes the texture before it
*/
const createAtlasSetter = (layers) => {
  let texture = null;

  return (atlas) => {
    texture?.dispose();
    texture = createAtlasTexture(atlas);
    layers.forEach((layer) => layer.setTexture(texture));
  };
};

/*
  onContextLost() and onContextRestored() follow the WebGL context of the canvas. three.js restores its own state, but
  the canvas stays black until the next resize and render.
*/
export const createMapRenderer = (canvas, { onContextLost, onContextRestored }) => {
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false });
  const camera = new OrthographicCamera();
  const scene = new Scene();
  const tiles = createQuadLayer();
  const entities = createQuadLayer();
  const ghosts = createQuadLayer(createGhostMaterial());
  const walkable = createQuadLayer(createWalkableMaterial());
  const roads = createQuadLayer(createRoadMaterial());
  const highlight = createQuadLayer(createHighlightMaterial());
  const selection = createQuadLayer(createHighlightMaterial());
  const overlay = createOverlayLayer();
  const layers = [tiles, entities, ghosts, walkable, roads, highlight, selection, overlay];

  walkable.mesh.renderOrder = WALKABLE_RENDER_ORDER;
  roads.mesh.renderOrder = WALKABLE_RENDER_ORDER;
  highlight.mesh.renderOrder = HIGHLIGHT_RENDER_ORDER;
  selection.mesh.renderOrder = HIGHLIGHT_RENDER_ORDER;
  renderer.setClearColor(BACKGROUND_COLOR);
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  scene.add(tiles.mesh, entities.mesh, ghosts.mesh, walkable.mesh, roads.mesh, highlight.mesh, selection.mesh, ...overlay.objects);

  const resize = (width, height, pixelRatio) => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  };

  const render = (view) => {
    updateCameraFrustum(camera, renderer, view);
    updateCameraDepth(camera, layers);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  // The view that render() uses: the centre moves less than one pixel so that the source pixels stay crisp
  const getDrawnView = (view) => snapView(renderer, view);

  return {
    tiles,
    entities,
    ghosts,
    walkable,
    roads,
    highlight,
    selection,
    overlay,
    setTileAtlas: createAtlasSetter([tiles, walkable, roads, highlight]),
    setEntityAtlas: createAtlasSetter([entities, ghosts, selection]),
    assertAtlasFits: (size) => assertAtlasFits(size, renderer.capabilities.maxTextureSize),
    resize,
    render,
    getDrawnView,
  };
};
