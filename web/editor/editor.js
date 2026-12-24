import { serializeMap } from "../../parsers/map-writer.js";
import { filterEntities, formatLevelSlice, stepMaxLevel } from "../display-options.js";
import { findEmptyTiles } from "../tile-atlas.js";
import { canRedo, canUndo, commit, createHistory, isDirty, markSaved, redo, undo } from "./history.js";
import { formatHoverInfo, formatTileLabel } from "./hover-info.js";
import { HIT_TILE, buildTileOpacity, pickAt, pickTile } from "./picking.js";
import {
  ACTION_LEVEL_DOWN,
  ACTION_LEVEL_UP,
  ACTION_REDO,
  ACTION_SAVE,
  ACTION_TOOL,
  ACTION_UNDO,
} from "./shortcuts.js";
import { strokePoints } from "./stroke.js";
import {
  TOOL_EYEDROPPER,
  TOOL_INSPECT,
  TOOL_STACK,
  applyTool,
  findEraseTile,
  highlightFor,
  isDragTool,
  isEditTool,
} from "./tools.js";

// World units (source pixels) between two picks of a drag. A tile top is 64 x 32 pixels.
const STROKE_SPACING = 8;
const LEVEL_DOWN = -1;
const LEVEL_UP = 1;
const SAVE_FOLDER = "output/edited";

const firstVisibleTile = (tiles, emptyTiles) => tiles.keys().find((tileNumber) => !emptyTiles.has(tileNumber)) ?? 0;

/*
  The state and the rules of the tile editor. It draws through the viewer and shows its state through ui and
  tilePalette. saveMap(name, bytes) writes the edited copy, onSaved(name) and onError(error) report the result.
  A gesture is one press of the pointer with a tool, with its drag: it picks on the map as it was at its start
  (gesture.source), so that a drag does not dig through the tiles that it changes, and it is one undo step.
*/
export const createEditor = ({ viewer, ui, tilePalette, tiles, tileTypes, saveMap, onSaved, onError }) => {
  const emptyTiles = findEmptyTiles(tiles);
  const tileOpacity = buildTileOpacity(tiles);
  const eraseTile = findEraseTile(emptyTiles);

  let scene = null;
  let history = null;
  let gesture = null;
  let tool = TOOL_INSPECT;
  let selectedTile = firstVisibleTile(tiles, emptyTiles);
  let display = { maxLevel: Infinity, hiddenKinds: new Set() };
  let visibleEntities = [];
  let hoverPoint = null;
  let saveNote = "";

  const pickMap = () => gesture?.source ?? history.present;

  const buildPickScene = () => ({
    map: pickMap(),
    tileOpacity,
    entities: visibleEntities,
    composedFrames: scene.composedFrames,
    maxLevel: display.maxLevel,
  });

  // Inspect shows the nearer of a tile and an entity. An edit tool acts on tiles, so an entity does not hide a tile from it.
  const pickUnderPointer = () => {
    if (scene === null || hoverPoint === null) {
      return null;
    }

    if (tool === TOOL_INSPECT) {
      return pickAt(buildPickScene(), hoverPoint);
    }

    const tile = pickTile(pickMap(), tileOpacity, hoverPoint, display.maxLevel);

    return tile === null ? null : { kind: HIT_TILE, tile };
  };

  const refreshHover = () => {
    const hit = pickUnderPointer();
    const pickedTile = hit?.kind === HIT_TILE ? hit.tile : null;

    ui.setHoverInfo(formatHoverInfo(hit, tileTypes));
    viewer.setHighlight(scene === null ? null : highlightFor(tool, pickMap(), pickedTile, selectedTile));
  };

  const refreshHistoryUi = () => {
    ui.setHistoryState({
      canUndo: history !== null && canUndo(history),
      canRedo: history !== null && canRedo(history),
      canSave: history !== null,
      isDirty: history !== null && isDirty(history),
      saveNote,
    });
  };

  const applyDisplay = (newDisplay) => {
    display = newDisplay;
    visibleEntities = filterEntities(scene.entities, display, scene.map);
    viewer.setDisplay(display);
    ui.setLevelSlice(formatLevelSlice(display.maxLevel, scene.map));
    refreshHover();
  };

  const showHistoryMap = (newHistory) => {
    history = newHistory;
    saveNote = "";
    viewer.setMap(history.present);
    refreshHistoryUi();
    refreshHover();
  };

  const selectTile = (tileNumber) => {
    selectedTile = tileNumber;
    tilePalette.setSelected(tileNumber, formatTileLabel(tileNumber, tileTypes));
    refreshHover();
  };

  const setTool = (newTool) => {
    tool = newTool;
    ui.setTool(tool);
    refreshHover();
  };

  // A tile that the stack tool puts above the level slice would not be visible
  const showStackTarget = (pickedTile) => {
    const target = tool === TOOL_STACK ? highlightFor(tool, gesture.map, pickedTile, selectedTile) : null;

    if (target !== null && target.y > display.maxLevel) {
      applyDisplay({ ...display, maxLevel: target.y });
    }
  };

  const applyToolAt = (worldPoint) => {
    const pickedTile = pickTile(gesture.source, tileOpacity, worldPoint, display.maxLevel);
    const map = applyTool(tool, gesture.map, pickedTile, selectedTile, eraseTile);

    if (map === gesture.map) {
      return;
    }

    gesture.map = map;
    viewer.setMap(map);
    showStackTarget(pickedTile);
  };

  const pickSelectedTile = (worldPoint) => {
    const pickedTile = pickTile(history.present, tileOpacity, worldPoint, display.maxLevel);

    if (pickedTile !== null) {
      selectTile(pickedTile.tileNumber);
    }
  };

  const handleEditStart = (worldPoint) => {
    if (scene === null) {
      return;
    }

    if (tool === TOOL_EYEDROPPER) {
      return pickSelectedTile(worldPoint);
    }

    gesture = { source: history.present, map: history.present, lastPoint: worldPoint };
    applyToolAt(worldPoint);
  };

  const handleEditMove = (worldPoint) => {
    if (gesture === null || !isDragTool(tool)) {
      return;
    }

    strokePoints(gesture.lastPoint, worldPoint, STROKE_SPACING).forEach(applyToolAt);
    gesture.lastPoint = worldPoint;
  };

  const handleEditEnd = () => {
    if (gesture === null) {
      return;
    }

    const { map } = gesture;

    gesture = null;
    showHistoryMap(commit(history, map));
  };

  const handleHover = (worldPoint) => {
    hoverPoint = worldPoint;
    refreshHover();
  };

  const stepHistory = (step) => {
    if (history !== null && gesture === null) {
      showHistoryMap(step(history));
    }
  };

  const stepLevel = (delta) => {
    if (scene !== null) {
      applyDisplay({ ...display, maxLevel: stepMaxLevel(display.maxLevel, delta, scene.map) });
    }
  };

  const save = async () => {
    if (history === null) {
      return;
    }

    const savedScene = scene;
    const map = history.present;

    await saveMap(scene.mapName, serializeMap(map));

    if (scene !== savedScene) {
      return;
    }

    history = markSaved(history, map);
    saveNote = `Saved ${SAVE_FOLDER}/${scene.mapName}`;
    refreshHistoryUi();
    onSaved(scene.mapName);
  };

  const actionHandlers = {
    [ACTION_TOOL]: ({ tool: newTool }) => setTool(newTool),
    [ACTION_UNDO]: () => stepHistory(undo),
    [ACTION_REDO]: () => stepHistory(redo),
    [ACTION_SAVE]: () => save().catch(onError),
    [ACTION_LEVEL_DOWN]: () => stepLevel(LEVEL_DOWN),
    [ACTION_LEVEL_UP]: () => stepLevel(LEVEL_UP),
  };

  const handleAction = (action) => actionHandlers[action.type](action);

  const setKindShown = (kind, isShown) => {
    const hiddenKinds = new Set(display.hiddenKinds);

    if (isShown) {
      hiddenKinds.delete(kind);
    } else {
      hiddenKinds.add(kind);
    }

    display = { ...display, hiddenKinds };

    if (scene !== null) {
      applyDisplay(display);
    }
  };

  /*
    Starts the editing of a loaded scene. The level slice stays when the scene has the same map file as before.
  */
  const setScene = (newScene) => {
    const highestLevel = newScene.map.ySize - 1;
    const keepsSlice = newScene.mapName === scene?.mapName;

    scene = newScene;
    gesture = null;
    saveNote = "";
    history = createHistory(newScene.map);
    applyDisplay({ ...display, maxLevel: keepsSlice ? Math.min(display.maxLevel, highestLevel) : highestLevel });
    refreshHistoryUi();
  };

  viewer.setEditHandlers({
    isEditToolActive: () => isEditTool(tool),
    onHover: handleHover,
    onEditStart: handleEditStart,
    onEditMove: handleEditMove,
    onEditEnd: handleEditEnd,
  });
  setTool(tool);
  selectTile(selectedTile);
  refreshHistoryUi();

  return {
    setScene,
    handleAction,
    selectTile,
    setKindShown,
    isDirty: () => history !== null && isDirty(history),
    getMapName: () => scene?.mapName ?? null,
  };
};
