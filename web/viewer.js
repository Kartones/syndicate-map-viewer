import { attachControls } from "./controls.js";
import { filterEntities } from "./display-options.js";
import { buildEntityInstances } from "./entity-instances.js";
import { buildMapInstances, buildTileInstance, computeInstanceBounds } from "./map-instances.js";
import { createMapRenderer } from "./map-renderer.js";
import { layoutSpriteAtlas, paintSpriteAtlas } from "./sprite-atlas.js";
import { buildTileAtlas, findEmptyTiles } from "./tile-atlas.js";
import {
  ZOOM_ACTION_FIT,
  ZOOM_ACTION_IN,
  createInitialView,
  panView,
  screenToWorld,
  stepZoom,
  zoomAtPoint,
} from "./view-state.js";

const NO_VIEW_PARAMS = Object.freeze({ zoom: null, x: null, y: null });
const ZOOM_IN = 1;
const ZOOM_OUT = -1;
const SHOW_ALL = Object.freeze({ maxLevel: Infinity, hiddenKinds: new Set() });
const NO_EDIT_HANDLERS = Object.freeze({
  isEditToolActive: () => false,
  onHover: () => {},
  onEditStart: () => {},
  onEditMove: () => {},
  onEditEnd: () => {},
});

const isSameTile = (a, b) =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.z === b.z && a.tileNumber === b.tileNumber);

/*
  Renders on demand: every change asks for one frame, and several changes before that frame share it.
  A scene is { mapName, map, entities, composedFrames }. The editor replaces the map of the scene with setMap.
  The quads of a layer are computed again in the frame that follows a change of the map, the display or the highlight.
*/
export const createViewer = (canvas, tiles, { onViewChange, onTileAtlasChange }) => {
  const renderer = createMapRenderer(canvas);
  const emptyTiles = findEmptyTiles(tiles);
  const stale = { tiles: false, entities: false, highlight: false };

  let view = { x: 0, y: 0, zoom: 1 };
  let palette = null;
  let scene = null;
  let map = null;
  let display = SHOW_ALL;
  let highlight = null;
  let pointer = null;
  let editHandlers = NO_EDIT_HANDLERS;
  let isFrameRequested = false;
  let isResizePending = true;

  const getViewport = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
  const getViewportCentre = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
  const toWorld = (point) => screenToWorld(renderer.getDrawnView(view), point, getViewport());

  const refreshStaleLayers = () => {
    if (stale.tiles) {
      renderer.tiles.setInstances(buildMapInstances(map, emptyTiles, display.maxLevel));
    }

    if (stale.entities) {
      const entities = filterEntities(scene.entities, display, map);

      renderer.entities.setInstances(buildEntityInstances(entities, scene.composedFrames, scene.layout.rects, map));
    }

    if (stale.highlight) {
      renderer.highlight.setInstances(buildTileInstance(map, highlight));
    }

    Object.assign(stale, { tiles: false, entities: false, highlight: false });
  };

  const renderFrame = () => {
    isFrameRequested = false;

    if (isResizePending) {
      isResizePending = false;
      renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    }

    refreshStaleLayers();
    renderer.render(view);
  };

  const requestRender = () => {
    if (isFrameRequested) {
      return;
    }

    isFrameRequested = true;
    requestAnimationFrame(renderFrame);
  };

  const markStale = (layers) => {
    if (scene === null) {
      return;
    }

    Object.assign(stale, layers);
    requestRender();
  };

  const emitHover = () => editHandlers.onHover(pointer === null ? null : toWorld(pointer));

  const setView = (newView) => {
    view = newView;
    onViewChange(view);
    requestRender();
    emitHover();
  };

  const paintEntityAtlas = () => {
    if (palette === null || scene === null || scene.layout.rects.size === 0) {
      return;
    }

    renderer.entities.setAtlas(paintSpriteAtlas(scene.layout, scene.composedFrames, palette));
  };

  const setPalette = (newPalette) => {
    const tileAtlas = buildTileAtlas(tiles, newPalette);

    palette = newPalette;
    renderer.tiles.setAtlas(tileAtlas);
    renderer.highlight.setAtlas(tileAtlas);
    paintEntityAtlas();
    onTileAtlasChange(tileAtlas);
    requestRender();
  };

  const setScene = (newScene, viewParams = NO_VIEW_PARAMS) => {
    const isNewMap = newScene.mapName !== scene?.mapName;
    const bounds = computeInstanceBounds(buildMapInstances(newScene.map, emptyTiles));

    scene = { ...newScene, layout: layoutSpriteAtlas(newScene.composedFrames), bounds };
    map = newScene.map;
    highlight = null;
    paintEntityAtlas();

    if (isNewMap) {
      setView(createInitialView(viewParams, scene.bounds, getViewport()));
    }

    markStale({ tiles: true, entities: true, highlight: true });
  };

  const setMap = (newMap) => {
    map = newMap;
    markStale({ tiles: true, highlight: true });
  };

  const setDisplay = (newDisplay) => {
    display = newDisplay;
    markStale({ tiles: true, entities: true });
  };

  const setHighlight = (tile) => {
    if (isSameTile(tile, highlight)) {
      return;
    }

    highlight = tile;
    markStale({ highlight: true });
  };

  const zoomBy = (direction, zoomPointer) => {
    const zoom = stepZoom(view.zoom, direction);

    if (zoom !== view.zoom) {
      setView(zoomAtPoint(view, zoom, zoomPointer, getViewport()));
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

  const handleHover = (point) => {
    pointer = point;
    emitHover();
  };

  attachControls(canvas, {
    onPan: (deltaX, deltaY) => setView(panView(view, deltaX, deltaY)),
    onWheelZoom: zoomBy,
    onZoomAction: applyZoomAction,
    onResize: handleResize,
    isEditToolActive: () => editHandlers.isEditToolActive(),
    onEditStart: (point) => editHandlers.onEditStart(toWorld(point)),
    onEditMove: (point) => editHandlers.onEditMove(toWorld(point)),
    onEditEnd: () => editHandlers.onEditEnd(),
    onHover: handleHover,
  });

  /*
    handlers: { isEditToolActive(), onHover(worldPoint or null), onEditStart(worldPoint), onEditMove(worldPoint), onEditEnd() }
  */
  const setEditHandlers = (handlers) => {
    editHandlers = handlers;
  };

  return { setPalette, setScene, setMap, setDisplay, setHighlight, setEditHandlers, applyZoomAction };
};
