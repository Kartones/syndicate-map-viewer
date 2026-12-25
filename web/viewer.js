import { attachControls } from "./controls.js";
import { filterEntities } from "./display-options.js";
import { buildEntityInstances } from "./entity-instances.js";
import { buildMapInstances, buildTileInstance, computeInstanceBounds } from "./map-instances.js";
import { createMapRenderer } from "./map-renderer.js";
import { buildOverlayGeometry } from "./overlay-geometry.js";
import { projectPosition } from "./projection.js";
import { layoutSpriteAtlas, paintSpriteAtlas } from "./sprite-atlas.js";
import { buildTileAtlas, findEmptyTiles } from "./tile-atlas.js";
import {
  ZOOM_ACTION_FIT,
  ZOOM_ACTION_IN,
  createInitialView,
  gestureForPointer,
  panView,
  screenToWorld,
  stepZoom,
  zoomAtPoint,
} from "./view-state.js";

const NO_VIEW_PARAMS = Object.freeze({ zoom: null, x: null, y: null });
const ZOOM_IN = 1;
const ZOOM_OUT = -1;
const SHOW_ALL = Object.freeze({ maxLevel: Infinity, hiddenKinds: new Set() });
const NO_OVERLAY = Object.freeze({ lines: [], markers: [], rings: [] });
const NO_EDIT_HANDLERS = Object.freeze({
  gestureFor: (press) => gestureForPointer({ ...press, isEditToolActive: false }),
  onHover: () => {},
  onEditStart: () => {},
  onEditMove: () => {},
  onEditEnd: () => {},
});

const isSameTile = (a, b) =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.z === b.z && a.tileNumber === b.tileNumber);

/*
  Renders on demand: every change asks for one frame, and several changes before that frame share it.
  A scene is { mapName, map, entities, composedFrames }. The editor replaces the map and the entities of the scene
  with setMap and setEntities. The quads of a layer are computed again in the frame that follows a change of the map,
  the entities, the display, the highlight, the selection or the overlay.
*/
export const createViewer = (canvas, tiles, { onViewChange, onTileAtlasChange }) => {
  const renderer = createMapRenderer(canvas);
  const emptyTiles = findEmptyTiles(tiles);
  const stale = { tiles: false, entities: false, highlight: false, selection: false, overlay: false };

  let view = { x: 0, y: 0, zoom: 1 };
  let palette = null;
  let scene = null;
  let map = null;
  let entities = [];
  let display = SHOW_ALL;
  let highlight = null;
  let selectedEntity = null;
  let overlay = NO_OVERLAY;
  let pointer = null;
  let editHandlers = NO_EDIT_HANDLERS;
  let isFrameRequested = false;
  let isResizePending = true;

  const getViewport = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
  const getViewportCentre = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
  const toWorld = (point) => screenToWorld(renderer.getDrawnView(view), point, getViewport());

  const buildInstancesOf = (shownEntities) =>
    buildEntityInstances(shownEntities, scene.composedFrames, scene.layout.rects, map);

  const refreshStaleLayers = () => {
    if (stale.tiles) {
      renderer.tiles.setInstances(buildMapInstances(map, emptyTiles, display.maxLevel));
    }

    if (stale.entities) {
      renderer.entities.setInstances(buildInstancesOf(filterEntities(entities, display, map)));
    }

    if (stale.highlight) {
      renderer.highlight.setInstances(buildTileInstance(map, highlight));
    }

    if (stale.selection) {
      renderer.selection.setInstances(buildInstancesOf(selectedEntity === null ? [] : [selectedEntity]));
    }

    if (stale.overlay) {
      renderer.overlay.setGeometry(buildOverlayGeometry(overlay, map));
    }

    Object.assign(stale, { tiles: false, entities: false, highlight: false, selection: false, overlay: false });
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

    const atlas = paintSpriteAtlas(scene.layout, scene.composedFrames, palette);

    renderer.entities.setAtlas(atlas);
    renderer.selection.setAtlas(atlas);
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
    entities = newScene.entities;
    highlight = null;
    selectedEntity = null;
    overlay = NO_OVERLAY;
    paintEntityAtlas();

    if (isNewMap) {
      setView(createInitialView(viewParams, scene.bounds, getViewport()));
    }

    markStale({ tiles: true, entities: true, highlight: true, selection: true, overlay: true });
  };

  const setMap = (newMap) => {
    map = newMap;
    markStale({ tiles: true, highlight: true });
  };

  // The entities must use frames of the scene: a move or a delete of an entity of the scene does
  const setEntities = (newEntities) => {
    entities = newEntities;
    markStale({ entities: true });
  };

  // The entity to draw tinted over everything, or null
  const setSelectedEntity = (entity) => {
    if (entity === selectedEntity) {
      return;
    }

    selectedEntity = entity;
    markStale({ selection: true });
  };

  // The lines and the markers to draw over the map (see overlay-geometry.js)
  const setOverlay = (newOverlay) => {
    overlay = newOverlay;
    markStale({ overlay: true });
  };

  // Puts a position { tileI, tileJ, tileK } of the level in the centre of the view
  const centreOn = (position) => {
    if (scene !== null) {
      setView({ ...view, ...projectPosition(position, map) });
    }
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
    gestureFor: (press) => editHandlers.gestureFor(press),
    onEditStart: (point, press) => editHandlers.onEditStart(toWorld(point), press),
    onEditMove: (point) => editHandlers.onEditMove(toWorld(point)),
    onEditEnd: () => editHandlers.onEditEnd(),
    onHover: handleHover,
  });

  /*
    handlers: { gestureFor(press), onHover(worldPoint or null), onEditStart(worldPoint, press), onEditMove(worldPoint),
    onEditEnd() }, where press is { button, isSpaceDown }
  */
  const setEditHandlers = (handlers) => {
    editHandlers = handlers;
  };

  return {
    setPalette,
    setScene,
    setMap,
    setEntities,
    setSelectedEntity,
    setOverlay,
    centreOn,
    setDisplay,
    setHighlight,
    setEditHandlers,
    applyZoomAction,
  };
};
