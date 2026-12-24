import { attachControls } from "./controls.js";
import { buildEntityInstances } from "./entity-instances.js";
import { buildMapInstances, computeInstanceBounds } from "./map-instances.js";
import { createMapRenderer } from "./map-renderer.js";
import { layoutSpriteAtlas, paintSpriteAtlas } from "./sprite-atlas.js";
import { buildTileAtlas, findEmptyTiles } from "./tile-atlas.js";
import {
  ZOOM_ACTION_FIT,
  ZOOM_ACTION_IN,
  createInitialView,
  panView,
  stepZoom,
  zoomAtPoint,
} from "./view-state.js";

const NO_VIEW_PARAMS = Object.freeze({ zoom: null, x: null, y: null });
const ZOOM_IN = 1;
const ZOOM_OUT = -1;

/*
  Renders on demand: every change asks for one frame, and several changes before that frame share it.
  A scene is { mapName, map, entities, composedFrames }.
*/
export const createViewer = (canvas, tiles, { onViewChange }) => {
  const renderer = createMapRenderer(canvas);
  const emptyTiles = findEmptyTiles(tiles);

  let view = { x: 0, y: 0, zoom: 1 };
  let palette = null;
  let scene = null;
  let isFrameRequested = false;
  let isResizePending = true;

  const getViewport = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
  const getViewportCentre = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });

  const renderFrame = () => {
    isFrameRequested = false;

    if (isResizePending) {
      isResizePending = false;
      renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    }

    renderer.render(view);
  };

  const requestRender = () => {
    if (isFrameRequested) {
      return;
    }

    isFrameRequested = true;
    requestAnimationFrame(renderFrame);
  };

  const setView = (newView) => {
    view = newView;
    onViewChange(view);
    requestRender();
  };

  const paintEntityAtlas = () => {
    if (palette === null || scene === null || scene.layout.rects.size === 0) {
      return;
    }

    renderer.entities.setAtlas(paintSpriteAtlas(scene.layout, scene.composedFrames, palette));
  };

  const setPalette = (newPalette) => {
    palette = newPalette;
    renderer.tiles.setAtlas(buildTileAtlas(tiles, palette));
    paintEntityAtlas();
    requestRender();
  };

  const setScene = (newScene, viewParams = NO_VIEW_PARAMS) => {
    const isNewMap = newScene.mapName !== scene?.mapName;
    const tileInstances = buildMapInstances(newScene.map, emptyTiles);
    const layout = layoutSpriteAtlas(newScene.composedFrames);

    scene = { ...newScene, layout, bounds: computeInstanceBounds(tileInstances) };
    renderer.tiles.setInstances(tileInstances);
    renderer.entities.setInstances(
      buildEntityInstances(scene.entities, scene.composedFrames, layout.rects, scene.map)
    );
    paintEntityAtlas();

    if (isNewMap) {
      setView(createInitialView(viewParams, scene.bounds, getViewport()));
    }

    requestRender();
  };

  const zoomBy = (direction, pointer) => {
    const zoom = stepZoom(view.zoom, direction);

    if (zoom !== view.zoom) {
      setView(zoomAtPoint(view, zoom, pointer, getViewport()));
    }
  };

  const fitToMap = () => {
    if (scene !== null) {
      setView(createInitialView(NO_VIEW_PARAMS, scene.bounds, getViewport()));
    }
  };

  const applyZoomAction = (action) => {
    if (action === ZOOM_ACTION_FIT) {
      return fitToMap();
    }

    zoomBy(action === ZOOM_ACTION_IN ? ZOOM_IN : ZOOM_OUT, getViewportCentre());
  };

  const handleResize = () => {
    isResizePending = true;
    requestRender();
  };

  attachControls(canvas, {
    onPan: (deltaX, deltaY) => setView(panView(view, deltaX, deltaY)),
    onWheelZoom: zoomBy,
    onZoomAction: applyZoomAction,
    onResize: handleResize,
  });

  return { setPalette, setScene, applyZoomAction };
};
