import { GIF_FRAME_DELAY_MS } from "../constants.js";
import { frameAtTick, isAnimated, listLoopFrames } from "./animation-frames.js";
import { attachControls } from "./controls.js";
import { createFloorWorld } from "../parsers/game-floor.js";
import { filterEntities, splitByGameDrawing } from "./display-options.js";
import { buildEntityInstances } from "./entity-instances.js";
import { buildMapInstances, buildTileInstances, computeInstanceBounds } from "./map-instances.js";
import { createMapRenderer } from "./map-renderer.js";
import { buildOverlayGeometry } from "./overlay-geometry.js";
import { projectPosition } from "./projection.js";
import { layoutSpriteAtlas, paintSpriteAtlas } from "./sprite-atlas.js";
import { buildTileAtlas, findEmptyTiles } from "./tile-atlas.js";
import { clampViewToMap } from "./view-clamp.js";
import {
  ZOOM_ACTION_FIT,
  ZOOM_ACTION_IN,
  ZOOM_IN,
  ZOOM_OUT,
  createInitialView,
  gestureForPointer,
  panView,
  screenToWorld,
  stepZoom,
  zoomAtPoint,
} from "./view-state.js";
import { listFloorTiles } from "./walkable-tiles.js";

const NO_VIEW_PARAMS = Object.freeze({ zoom: null, x: null, y: null });
const SHOW_ALL = Object.freeze({ maxLevel: Infinity, hiddenKinds: new Set() });
const NO_OVERLAY = Object.freeze({ lines: [], markers: [], rings: [] });
const NO_VIEW_OPTIONS = Object.freeze({ walkable: false, animate: false, hidden: true });
const NO_FLOOR_TILES = Object.freeze({ floors: [], roads: [] });
const STILL = null;
const NO_STATUS = "";
const CONTEXT_LOST_STATUS = "The graphics stopped. The map comes back when the browser restarts them.";
const NOTHING_STALE = Object.freeze({
  spriteAtlas: false,
  tiles: false,
  entities: false,
  walkable: false,
  highlight: false,
  selection: false,
  overlay: false,
});
const NO_EDIT_HANDLERS = Object.freeze({
  gestureFor: (press) => gestureForPointer({ ...press, isEditToolActive: false }),
  onHover: () => {},
  onEditStart: () => {},
  onEditMove: () => {},
  onEditEnd: () => {},
});

const NO_TILES = Object.freeze([]);

const isSameTile = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.tileNumber === b.tileNumber;

const isSameTileList = (a, b) => a.length === b.length && a.every((tile, index) => isSameTile(tile, b[index]));

/*
  Renders on demand: every change asks for one frame, and several changes before that frame share it.
  A scene is { mapName, map, entities, composedFrames }. The editor replaces the map and the entities of the scene
  with setMap and setEntities. The quads of a layer are computed again in the frame that follows a change of the map,
  the entities, the display, the highlight, the selection or the overlay.
  tileTypes is the parsed COL01.DAT, or null: the viewer then cannot tint the floors.
  onViewChange(view, viewport) follows each change of the view and of the size of the window.
  onStatus(text) gets a text for the user when the browser stops the graphics, and an empty text when they are back.
  With the animate option a timer asks for one frame at each step of the animations, while the page is visible and
  an entity of the level has an animation. Without them no timer runs.
*/
export const createViewer = (canvas, tiles, { tileTypes, onViewChange, onTileAtlasChange, onStatus }) => {
  const renderer = createMapRenderer(canvas, {
    onContextLost: () => onStatus(CONTEXT_LOST_STATUS),
    onContextRestored: () => handleContextRestored(),
  });
  const emptyTiles = findEmptyTiles(tiles);
  const stale = { ...NOTHING_STALE };
  const loops = new Map();

  let view = { x: 0, y: 0, zoom: 1 };
  let palette = null;
  let scene = null;
  let map = null;
  let entities = [];
  let display = SHOW_ALL;
  let highlights = NO_TILES;
  let selectedEntity = null;
  let overlay = NO_OVERLAY;
  let viewOptions = NO_VIEW_OPTIONS;
  let animationTick = STILL;
  let animationStart = 0;
  let animationTimer = null;
  let pointer = null;
  let editHandlers = NO_EDIT_HANDLERS;
  let isFrameRequested = false;
  let isResizePending = true;

  const getViewport = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
  const getViewportCentre = () => ({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
  const toWorld = (point) => screenToWorld(renderer.getDrawnView(view), point, getViewport());

  const buildInstancesOf = (shownEntities, frameOf) =>
    buildEntityInstances(shownEntities, scene.composedFrames, scene.layout.rects, map, frameOf);

  const loopOf = (frameIndex) => {
    if (!loops.has(frameIndex)) {
      loops.set(frameIndex, listLoopFrames(scene.animation.frames, frameIndex));
    }

    return loops.get(frameIndex);
  };

  // The frame that the entity shows now: its current frame, or the frame of its animation at this step
  const drawnFrameOf = (entity) =>
    animationTick === STILL || scene.animation === null ? entity.currentFrame : frameAtTick(loopOf(entity.currentFrame), animationTick);

  // The floors and the roads by the floor function of the game. A train of the level gives a floor to its tile.
  const listShownFloorTiles = () =>
    viewOptions.walkable && tileTypes !== null ? listFloorTiles(createFloorWorld(map, tileTypes, entities), display.maxLevel) : NO_FLOOR_TILES;

  // The game does not draw some entities. The viewer draws them tinted, or not at all without the hidden option.
  const refreshEntities = () => {
    const { drawn, hidden } = splitByGameDrawing(filterEntities(entities, display, map), map);

    renderer.entities.setInstances(buildInstancesOf(drawn, drawnFrameOf));
    renderer.ghosts.setInstances(buildInstancesOf(viewOptions.hidden ? hidden : [], drawnFrameOf));
  };

  const refreshFloors = () => {
    const { floors, roads } = listShownFloorTiles();

    renderer.walkable.setInstances(buildTileInstances(map, floors));
    renderer.roads.setInstances(buildTileInstances(map, roads));
  };

  const refreshStaleLayers = () => {
    if (stale.spriteAtlas) {
      paintEntityAtlas();
    }

    if (stale.tiles) {
      renderer.tiles.setInstances(buildMapInstances(map, emptyTiles, display.maxLevel));
    }

    if (stale.entities) {
      refreshEntities();
    }

    if (stale.walkable) {
      refreshFloors();
    }

    if (stale.highlight) {
      renderer.highlight.setInstances(buildTileInstances(map, highlights));
    }

    if (stale.selection) {
      renderer.selection.setInstances(buildInstancesOf(selectedEntity === null ? [] : [selectedEntity], drawnFrameOf));
    }

    if (stale.overlay) {
      renderer.overlay.setGeometry(buildOverlayGeometry(overlay, map));
    }

    Object.assign(stale, NOTHING_STALE);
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
    view = map === null ? newView : clampViewToMap(newView, map);
    onViewChange(view, getViewport());
    requestRender();
    emitHover();
  };

  const paintEntityAtlas = () => {
    if (palette === null || scene === null || scene.layout.rects.size === 0) {
      return;
    }

    renderer.setEntityAtlas(paintSpriteAtlas(scene.layout, scene.composedFrames, palette));
  };

  const setPalette = (newPalette) => {
    const tileAtlas = buildTileAtlas(tiles, newPalette);

    palette = newPalette;
    renderer.setTileAtlas(tileAtlas);
    onTileAtlasChange(tileAtlas);
    markStale({ spriteAtlas: true });
  };

  // Raises an error, and keeps the scene of before, when the images of the new scene do not fit in one texture
  const setScene = (newScene, viewParams = NO_VIEW_PARAMS) => {
    const layout = layoutSpriteAtlas(newScene.composedFrames);

    renderer.assertAtlasFits(layout);

    const isNewMap = newScene.mapName !== scene?.mapName;
    const bounds = computeInstanceBounds(buildMapInstances(newScene.map, emptyTiles));

    scene = { ...newScene, layout, bounds };
    map = newScene.map;
    entities = newScene.entities;
    highlights = NO_TILES;
    selectedEntity = null;
    overlay = NO_OVERLAY;
    loops.clear();

    if (isNewMap) {
      setView(createInitialView(viewParams, scene.bounds, getViewport()));
    }

    markStale({ spriteAtlas: true, tiles: true, entities: true, walkable: true, highlight: true, selection: true, overlay: true });
    syncAnimation();
  };

  // A tile 4 hides the entities that are in it, so a new map also draws the entities again
  const setMap = (newMap) => {
    map = newMap;
    markStale({ tiles: true, entities: true, walkable: true, highlight: true });
  };

  // The entities must use frames of the scene: a move or a delete of an entity of the scene does.
  // A train gives a floor to its tile, so the floors follow the entities.
  const setEntities = (newEntities) => {
    entities = newEntities;
    markStale({ entities: true, walkable: true });
    syncAnimation();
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
    markStale({ tiles: true, entities: true, walkable: true });
  };

  const hasAnimatedEntity = () =>
    scene !== null && scene.animation !== null && entities.some((entity) => isAnimated(loopOf(entity.currentFrame)));

  const canAnimate = () => viewOptions.animate && document.visibilityState === "visible" && hasAnimatedEntity();

  const stepAnimation = () => {
    animationTick = Math.floor((performance.now() - animationStart) / GIF_FRAME_DELAY_MS);
    animationTimer = setTimeout(stepAnimation, GIF_FRAME_DELAY_MS);
    markStale({ entities: true, selection: true });
  };

  const stopAnimation = () => {
    clearTimeout(animationTimer);
    animationTimer = null;
  };

  // Without the animate option the entities are still
  const syncAnimation = () => {
    if (canAnimate() && animationTimer === null) {
      animationStart = performance.now() - (animationTick ?? 0) * GIF_FRAME_DELAY_MS;
      stepAnimation();
    }

    if (!canAnimate()) {
      stopAnimation();
    }

    if (!viewOptions.animate && animationTick !== STILL) {
      animationTick = STILL;
      markStale({ entities: true, selection: true });
    }
  };

  // options is { walkable, animate, hidden }: tint the floors and the roads, play the animations, and draw the
  // entities that the game does not draw
  const setViewOptions = (options) => {
    viewOptions = options;
    markStale({ walkable: true, entities: true });
    syncAnimation();
  };

  // The tile images to draw tinted over the map, [{ x, y, z, tileNumber }], in paint order
  const setHighlights = (tiles) => {
    if (isSameTileList(tiles, highlights)) {
      return;
    }

    highlights = tiles;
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
    onViewChange(view, getViewport());
    requestRender();
  };

  const handleContextRestored = () => {
    onStatus(NO_STATUS);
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

  document.addEventListener("visibilitychange", syncAnimation);

  /*
    handlers: { gestureFor(press), onHover(worldPoint or null), onEditStart(worldPoint, press), onEditMove(worldPoint),
    onEditEnd() }, where press is { button, isSpaceDown, isShiftDown }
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
    setViewOptions,
    setHighlights,
    setEditHandlers,
    applyZoomAction,
  };
};
