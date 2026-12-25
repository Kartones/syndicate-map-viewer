import { OrthographicCamera, Scene, Vector2, WebGLRenderer } from "three";

import { createOverlayLayer } from "./overlay-layer.js";
import { createQuadLayer } from "./quad-layer.js";
import { createGhostMaterial, createHighlightMaterial, createRoadMaterial, createWalkableMaterial } from "./quad-material.js";
import { snapViewToPixels } from "./view-state.js";

const BACKGROUND_COLOR = 0x000000;
const CAMERA_NEAR = 0.5;
// Instances use z = depth key in [0, maxDepth]. The camera sits one unit in front of the nearest one.
const CAMERA_DISTANCE_TO_NEAREST = 1;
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

const updateCameraDepth = (camera, maxDepth) => {
  camera.near = CAMERA_NEAR;
  camera.position.z = maxDepth + CAMERA_DISTANCE_TO_NEAREST;
  camera.far = camera.position.z + CAMERA_DISTANCE_TO_NEAREST;
};

export const createMapRenderer = (canvas) => {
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

  walkable.mesh.renderOrder = WALKABLE_RENDER_ORDER;
  roads.mesh.renderOrder = WALKABLE_RENDER_ORDER;
  highlight.mesh.renderOrder = HIGHLIGHT_RENDER_ORDER;
  selection.mesh.renderOrder = HIGHLIGHT_RENDER_ORDER;
  renderer.setClearColor(BACKGROUND_COLOR);
  scene.add(tiles.mesh, entities.mesh, ghosts.mesh, walkable.mesh, roads.mesh, highlight.mesh, selection.mesh, ...overlay.objects);

  const resize = (width, height, pixelRatio) => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  };

  const render = (view) => {
    updateCameraFrustum(camera, renderer, view);
    updateCameraDepth(camera, Math.max(tiles.getMaxDepth(), entities.getMaxDepth(), ghosts.getMaxDepth()));
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  // The view that render() uses: the centre moves less than one pixel so that the source pixels stay crisp
  const getDrawnView = (view) => snapView(renderer, view);

  return { tiles, entities, ghosts, walkable, roads, highlight, selection, overlay, resize, render, getDrawnView };
};
