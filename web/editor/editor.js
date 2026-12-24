import { serializeMap } from "../../parsers/map-writer.js";
import { filterEntities, formatLevelSlice, stepMaxLevel } from "../display-options.js";
import { listLevelEntities } from "../level-entities.js";
import { findEmptyTiles } from "../tile-atlas.js";
import { checkDelete } from "../../parsers/game-edit.js";
import { NO_SELECTION_REASON } from "../hints.js";
import {
  checkCloneNear,
  describeLock,
  dragOffset,
  findEntity,
  formatSlotUsage,
  offsetPosition,
  planClone,
  planDelete,
  planMove,
} from "./entity-tools.js";
import { canRedo, canUndo, commit, createHistory, isDirty, markSaved, redo, undo } from "./history.js";
import { formatEntityInfo, formatHoverInfo, formatTileLabel } from "./hover-info.js";
import { HIT_ENTITY, HIT_TILE, buildTileOpacity, pickAt, pickEntity, pickTile } from "./picking.js";
import { planSave } from "./save-plan.js";
import {
  ACTION_ENTITY_CLONE,
  ACTION_ENTITY_DELETE,
  ACTION_ENTITY_NUDGE,
  ACTION_ENTITY_RAISE,
  ACTION_LEVEL_DOWN,
  ACTION_LEVEL_UP,
  ACTION_REDO,
  ACTION_SAVE,
  ACTION_SELECTION_CLEAR,
  ACTION_TOOL,
  ACTION_UNDO,
} from "./shortcuts.js";
import { strokePoints } from "./stroke.js";
import {
  TOOL_ENTITIES,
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
const NO_TEXT = "";
const NO_ENTITIES = Object.freeze([]);

const firstVisibleTile = (tiles, emptyTiles) => tiles.keys().find((tileNumber) => !emptyTiles.has(tileNumber)) ?? 0;

/*
  The state and the rules of the editor. It draws through the viewer and shows its state through ui and tilePalette.
  saveFile(name, bytes) writes an edited copy, onSaved({ mapName, levelName }) names the files that a save wrote
  (null for a file that it did not write) and onError(error) reports a failure.
  A state of the history is { map, level }: the map entity and the bytes of the level file, or null without a level.
  A gesture is one press of the pointer with a tool, with its drag. It works from the state at its start
  (gesture.source): a tile drag picks there, so that it does not dig through the tiles that it changes, and an
  entity drag moves the entity from its first position. A gesture is one undo step.
*/
export const createEditor = ({ viewer, ui, tilePalette, tiles, tileTypes, saveFile, onSaved, onError }) => {
  const emptyTiles = findEmptyTiles(tiles);
  const tileOpacity = buildTileOpacity(tiles);
  const eraseTile = findEraseTile(emptyTiles);
  const entitiesByLevel = new WeakMap();

  let scene = null;
  let history = null;
  let gesture = null;
  let shown = { map: null, level: null };
  let tool = TOOL_INSPECT;
  let selectedTile = firstVisibleTile(tiles, emptyTiles);
  let selection = null;
  let display = { maxLevel: Infinity, hiddenKinds: new Set() };
  let visibleEntities = NO_ENTITIES;
  let hoverPoint = null;
  let saveNote = NO_TEXT;
  let notice = NO_TEXT;

  const currentState = () => gesture?.state ?? history.present;
  const pickMap = () => (gesture?.source ?? history.present).map;

  const entitiesOf = (level) => {
    if (level === null) {
      return NO_ENTITIES;
    }

    if (!entitiesByLevel.has(level)) {
      entitiesByLevel.set(level, listLevelEntities(level));
    }

    return entitiesByLevel.get(level);
  };

  const describeEntityLock = (entity) => describeLock(currentState().level, scene.map, entity);

  const buildPickScene = () => ({
    map: pickMap(),
    tileOpacity,
    entities: visibleEntities,
    composedFrames: scene.composedFrames,
    maxLevel: display.maxLevel,
  });

  const pickEntityAt = (worldPoint) =>
    pickEntity(visibleEntities, scene.composedFrames, scene.map, worldPoint)?.entity ?? null;

  const pickTileHit = (worldPoint) => {
    const tile = pickTile(pickMap(), tileOpacity, worldPoint, display.maxLevel);

    return tile === null ? null : { kind: HIT_TILE, tile };
  };

  const pickEntityHit = (worldPoint) => {
    const entity = pickEntityAt(worldPoint);

    return entity === null ? null : { kind: HIT_ENTITY, entity };
  };

  // Inspect shows the nearer of a tile and an entity. A tile tool acts on tiles and the entities tool on entities.
  const pickUnderPointer = () => {
    if (scene === null || hoverPoint === null) {
      return null;
    }

    if (tool === TOOL_INSPECT) {
      return pickAt(buildPickScene(), hoverPoint);
    }

    return tool === TOOL_ENTITIES ? pickEntityHit(hoverPoint) : pickTileHit(hoverPoint);
  };

  const refreshHover = () => {
    const hit = pickUnderPointer();
    const pickedTile = hit?.kind === HIT_TILE ? hit.tile : null;
    const lock = hit?.kind === HIT_ENTITY ? describeEntityLock(hit.entity) : null;

    ui.setHoverInfo(formatHoverInfo(hit, tileTypes, lock));
    viewer.setHighlight(scene === null ? null : highlightFor(tool, pickMap(), pickedTile, selectedTile));
  };

  const describeSelection = (entity) => {
    const { level } = currentState();
    const info = formatEntityInfo(entity, describeEntityLock(entity));

    return `Selected: ${info} | ${formatSlotUsage(level, entity.kind)}`;
  };

  // The reasons why the selected entity cannot be cloned or deleted, for the buttons. null: the action is possible.
  const listActionReasons = (entity) => {
    if (entity === null) {
      return { cloneReason: NO_SELECTION_REASON, deleteReason: NO_SELECTION_REASON };
    }

    const { level } = currentState();

    return { cloneReason: checkCloneNear(level, scene.map, entity), deleteReason: checkDelete(level, entity) };
  };

  const refreshSelection = () => {
    const entity = findEntity(visibleEntities, selection);

    selection = entity;
    viewer.setSelectedEntity(entity);
    ui.setSelectionInfo(entity === null ? NO_TEXT : describeSelection(entity));
    ui.setEntityActions(listActionReasons(entity));
    ui.setNotice(notice);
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

  /*
    Draws the current state: only the part (tiles, entities) that changed since the last call
  */
  const showState = () => {
    const state = currentState();

    if (state.map !== shown.map) {
      viewer.setMap(state.map);
    }

    if (state.level !== shown.level) {
      viewer.setEntities(entitiesOf(state.level));
    }

    shown = state;
    visibleEntities = filterEntities(entitiesOf(state.level), display, scene.map);
    refreshSelection();
    refreshHover();
  };

  const applyDisplay = (newDisplay) => {
    display = newDisplay;
    viewer.setDisplay(display);
    ui.setLevelSlice(formatLevelSlice(display.maxLevel, scene.map));
    showState();
  };

  const showHistory = (newHistory) => {
    history = newHistory;
    saveNote = NO_TEXT;
    showState();
    refreshHistoryUi();
  };

  const select = (entity) => {
    selection = entity;
    notice = NO_TEXT;
    refreshSelection();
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
    const target = tool === TOOL_STACK ? highlightFor(tool, gesture.state.map, pickedTile, selectedTile) : null;

    if (target !== null && target.y > display.maxLevel) {
      applyDisplay({ ...display, maxLevel: target.y });
    }
  };

  const applyToolAt = (worldPoint) => {
    const pickedTile = pickTile(gesture.source.map, tileOpacity, worldPoint, display.maxLevel);
    const map = applyTool(tool, gesture.state.map, pickedTile, selectedTile, eraseTile);

    if (map === gesture.state.map) {
      return;
    }

    gesture.state = { ...gesture.state, map };
    showState();
    showStackTarget(pickedTile);
  };

  const pickSelectedTile = (worldPoint) => {
    const pickedTile = pickTile(history.present.map, tileOpacity, worldPoint, display.maxLevel);

    if (pickedTile !== null) {
      selectTile(pickedTile.tileNumber);
    }
  };

  const startEntityGesture = (worldPoint) => {
    const entity = pickEntityAt(worldPoint);

    select(entity);

    if (entity !== null) {
      gesture = { source: history.present, state: history.present, entity, startPoint: worldPoint };
    }
  };

  // The entity moves from its position at the start of the drag, on the plane of its altitude
  const dragEntity = (worldPoint) => {
    const { source, entity, startPoint } = gesture;
    const offset = dragOffset({ x: worldPoint.x - startPoint.x, y: worldPoint.y - startPoint.y });
    const { level, reason } = planMove(source.level, scene.map, entity, offsetPosition(entity, offset));

    notice = reason === null ? NO_TEXT : `Cannot move it there: ${reason}`;

    if (reason === null) {
      gesture.state = level === source.level ? source : { ...source, level };
    }

    showState();
  };

  const handleEditStart = (worldPoint) => {
    if (scene === null) {
      return;
    }

    if (tool === TOOL_ENTITIES) {
      return startEntityGesture(worldPoint);
    }

    if (tool === TOOL_EYEDROPPER) {
      return pickSelectedTile(worldPoint);
    }

    gesture = { source: history.present, state: history.present, lastPoint: worldPoint };
    applyToolAt(worldPoint);
  };

  const handleEditMove = (worldPoint) => {
    if (gesture?.entity !== undefined) {
      return dragEntity(worldPoint);
    }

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

    const { state } = gesture;

    gesture = null;
    showHistory(commit(history, state));
  };

  const handleHover = (worldPoint) => {
    hoverPoint = worldPoint;
    refreshHover();
  };

  const stepHistory = (step) => {
    if (history !== null && gesture === null) {
      notice = NO_TEXT;
      showHistory(step(history));
    }
  };

  const stepLevel = (delta) => {
    if (scene !== null) {
      applyDisplay({ ...display, maxLevel: stepMaxLevel(display.maxLevel, delta, scene.map) });
    }
  };

  /*
    An edit of the selected entity from the keyboard: plan(level, entity) returns { level, reason }.
    A refused edit changes nothing and shows the reason.
  */
  const editSelection = (plan, verb) => {
    if (selection === null || gesture !== null) {
      return;
    }

    const { level, reason } = plan(history.present.level, selection);

    notice = reason === null ? NO_TEXT : `Cannot ${verb} ${selection.kind} ${selection.index}: ${reason}`;

    if (reason !== null || level === history.present.level) {
      return refreshSelection();
    }

    showHistory(commit(history, { ...history.present, level }));
  };

  const moveSelection = (offset) =>
    editSelection((level, entity) => planMove(level, scene.map, entity, offsetPosition(entity, offset)), "move");

  const deleteSelection = () => editSelection((level, entity) => planDelete(level, entity), "delete");

  /*
    Puts a copy of the selected entity on a tile next to it and selects the copy, so that the user can drag it at once
  */
  const cloneSelection = () => {
    if (selection === null || gesture !== null) {
      return;
    }

    const { level, ref, reason } = planClone(history.present.level, scene.map, selection);

    notice = reason === null ? NO_TEXT : `Cannot clone ${selection.kind} ${selection.index}: ${reason}`;

    if (reason !== null) {
      return refreshSelection();
    }

    selection = ref;
    showHistory(commit(history, { ...history.present, level }));
  };

  const writeFiles = async (state, plan) => {
    if (plan.map) {
      await saveFile(scene.mapName, serializeMap(state.map));
    }

    if (plan.level) {
      await saveFile(scene.levelName, state.level);
    }
  };

  const save = async () => {
    if (history === null) {
      return;
    }

    const savedScene = scene;
    const state = history.present;
    const plan = planSave(history);
    const names = { mapName: plan.map ? scene.mapName : null, levelName: plan.level ? scene.levelName : null };

    await writeFiles(state, plan);

    if (scene !== savedScene) {
      return;
    }

    history = markSaved(history, state);
    saveNote = `Saved ${[names.mapName, names.levelName].filter((name) => name !== null).join(" and ")} to ${SAVE_FOLDER}`;
    refreshHistoryUi();
    onSaved(names);
  };

  const actionHandlers = {
    [ACTION_TOOL]: ({ tool: newTool }) => setTool(newTool),
    [ACTION_UNDO]: () => stepHistory(undo),
    [ACTION_REDO]: () => stepHistory(redo),
    [ACTION_SAVE]: () => save().catch(onError),
    [ACTION_LEVEL_DOWN]: () => stepLevel(LEVEL_DOWN),
    [ACTION_LEVEL_UP]: () => stepLevel(LEVEL_UP),
    [ACTION_ENTITY_NUDGE]: ({ tileI, tileJ }) => moveSelection({ tileI, tileJ }),
    [ACTION_ENTITY_RAISE]: ({ tileK }) => moveSelection({ tileK }),
    [ACTION_ENTITY_DELETE]: deleteSelection,
    [ACTION_ENTITY_CLONE]: cloneSelection,
    [ACTION_SELECTION_CLEAR]: () => select(null),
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
    selection = null;
    saveNote = NO_TEXT;
    notice = NO_TEXT;
    history = createHistory({ map: newScene.map, level: newScene.level });
    shown = history.present;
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
  ui.setEntityActions(listActionReasons(null));

  return {
    setScene,
    handleAction,
    selectTile,
    setKindShown,
    isDirty: () => history !== null && isDirty(history),
    getMapName: () => scene?.mapName ?? null,
  };
};
