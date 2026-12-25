import { filterEntities, stepMaxLevel } from "../display-options.js";
import { listLevelEntities } from "../level-entities.js";
import { GESTURE_EDIT, gestureForPointer } from "../view-state.js";
import {
  cloneSelection,
  deleteSelection,
  giveSelectionWeapon,
  moveSelection,
  removeSelectionWeapon,
  retargetObjective,
  setSelectionField,
} from "./entity-actions.js";
import { findEntity, isSameRef } from "./entity-tools.js";
import { commit, createHistory, markSaved, redo, undo } from "./history.js";
import { listShownScripts, listStepMarkers } from "./level-overlay.js";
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
import { TOOL_ENTITIES, TOOL_INSPECT, findTool } from "./tools.js";

export const EVENT_SCENE = "scene";
export const EVENT_HOVER = "hover";
export const EVENT_POINTER_DOWN = "pointer-down";
export const EVENT_POINTER_MOVE = "pointer-move";
export const EVENT_POINTER_UP = "pointer-up";
export const EVENT_ACTION = "action";
export const EVENT_SELECT_TILE = "select-tile";
export const EVENT_KIND_SHOWN = "kind-shown";
export const EVENT_HELP_TOGGLE = "help-toggle";
export const EVENT_HELP_CLOSE = "help-close";
export const EVENT_SAVED = "saved";
export const EVENT_FIELD = "field";
export const EVENT_WEAPON_GIVE = "weapon-give";
export const EVENT_WEAPON_REMOVE = "weapon-remove";
export const EVENT_OBJECTIVE_TARGET = "objective-target";
export const EVENT_ENTITY_SELECT = "entity-select";
export const EVENT_SCRIPTS_SHOWN = "scripts-shown";

export const EFFECT_SAVE = "save";
export const EFFECT_SAVED = "saved";
export const EFFECT_CENTRE = "centre";

const NO_TEXT = "";
const NO_ENTITIES = Object.freeze([]);
const NO_EFFECTS = Object.freeze([]);
const NO_SCRIPTS = Object.freeze([]);
const LEVEL_DOWN = -1;
const LEVEL_UP = 1;
const SAVE_FOLDER = "output/edited";

/*
  The state of the editor, as plain immutable data:
  scene         the loaded scene of web/scene-loader.js, or null
  history       the undo history (history.js) of states { map, level }: the map entity and the bytes of the level
                file, or null without a level
  gesture       null, or the press of the pointer with a tool that is not released yet:
                { toolId, source, state, ... }. source is the history state at its start and state is the state
                with the change of the gesture. A gesture is one undo step.
  tool          the id of the active tool (tools.js)
  selectedTile  the tile number that Paint and Stack write
  selection     the selected entity as { kind, index }, or null
  display       { maxLevel, hiddenKinds }: the level slice and the hidden entity kinds
  showsAllScripts   true when the editor draws the script of each pedestrian, not only of the selected one
  hoverPoint    the world point under the pointer, or null
  notice        the reason of the last refused edit
  saveNote      the text about the last save
  isHelpOpen    true while the help panel is open
*/
export const createEditorState = (selectedTile) =>
  Object.freeze({
    scene: null,
    history: null,
    gesture: null,
    tool: TOOL_INSPECT,
    selectedTile,
    selection: null,
    display: { maxLevel: Infinity, hiddenKinds: new Set() },
    showsAllScripts: false,
    hoverPoint: null,
    notice: NO_TEXT,
    saveNote: NO_TEXT,
    isHelpOpen: false,
  });

// The state that the page shows: with the change of a gesture that is not released yet
export const currentState = (state) => state.gesture?.state ?? state.history.present;

const listEntities = (level) => (level === null ? NO_ENTITIES : listLevelEntities(level));

export const listCurrentEntities = (state) => listEntities(currentState(state).level);

/*
  The entities that are drawn: the editor can pick and select only these
*/
export const listVisibleEntities = (state) => filterEntities(listCurrentEntities(state), state.display, state.scene.map);

/*
  The scripts that the editor draws over the map (see level-overlay.js)
*/
export const listDrawnScripts = (state) => {
  const { level } = currentState(state);

  return level === null ? NO_SCRIPTS : listShownScripts(level, state.selection, state.showsAllScripts);
};

/*
  What a tool or an entity action can read. context is { tileOpacity, eraseTile } of the loaded tile set.
  pickMap is the map as it was at the start of the gesture, so that a tool does not pick on its own changes.
  stepMarkers are the markers of the drawn scripts, which the Entities tool picks and drags.
*/
export const buildSession = (state, context, point = state.hoverPoint) => {
  const visibleEntities = listVisibleEntities(state);

  return {
    ...context,
    point,
    scene: state.scene,
    history: state.history,
    present: state.history.present,
    gesture: state.gesture,
    pickMap: (state.gesture?.source ?? state.history.present).map,
    display: state.display,
    selectedTile: state.selectedTile,
    visibleEntities,
    selectedEntity: findEntity(visibleEntities, state.selection),
    stepMarkers: listStepMarkers(listDrawnScripts(state)),
  };
};

/*
  What a press of the pointer starts in this state: a pan of the view or an edit with the active tool (view-state.js).
  press is { button, isSpaceDown }.
*/
export const gestureForPress = (state, press) =>
  gestureForPointer({ ...press, isEditToolActive: findTool(state.tool).isEditTool });

const toRef = (entity) => (entity === null ? null : { kind: entity.kind, index: entity.index });

const toPosition = ({ tileI, tileJ, tileK }) => ({ tileI, tileJ, tileK });

// A patch of a tool can name the selection with a parsed entity
const applyPatch = (state, patch) => ({
  ...state,
  ...patch,
  ...("selection" in patch ? { selection: toRef(patch.selection) } : {}),
});

const startScene = (state, { scene }) => {
  const highestLevel = scene.map.ySize - 1;
  const keepsSlice = scene.mapName === state.scene?.mapName;

  return {
    ...state,
    scene,
    history: createHistory({ map: scene.map, level: scene.level }),
    gesture: null,
    selection: null,
    notice: NO_TEXT,
    saveNote: NO_TEXT,
    display: { ...state.display, maxLevel: keepsSlice ? Math.min(state.display.maxLevel, highestLevel) : highestLevel },
  };
};

const pressPointer = (state, { point, button, isSpaceDown }, context) => {
  if (state.scene === null || gestureForPress(state, { button, isSpaceDown }) !== GESTURE_EDIT) {
    return state;
  }

  return applyPatch(state, findTool(state.tool).press(buildSession(state, context, point)));
};

const movePointer = (state, { point }, context) => {
  if (state.gesture === null) {
    return state;
  }

  return applyPatch(state, findTool(state.gesture.toolId).drag(buildSession(state, context, point)));
};

const releasePointer = (state) => {
  if (state.gesture === null) {
    return state;
  }

  return { ...state, gesture: null, saveNote: NO_TEXT, history: commit(state.history, state.gesture.state) };
};

const stepHistory = (step) => (state) => {
  if (state.history === null || state.gesture !== null) {
    return state;
  }

  return { ...state, notice: NO_TEXT, saveNote: NO_TEXT, history: step(state.history) };
};

const stepLevel = (delta) => (state) => {
  if (state.scene === null) {
    return state;
  }

  return { ...state, display: { ...state.display, maxLevel: stepMaxLevel(state.display.maxLevel, delta, state.scene.map) } };
};

// The Escape key closes the help first. The next press clears the selection.
const clearSelection = (state) =>
  state.isHelpOpen ? { ...state, isHelpOpen: false } : { ...state, selection: null, notice: NO_TEXT };

const editEntity = (edit) => (state, action, context) =>
  state.scene === null ? state : applyPatch(state, edit(buildSession(state, context), action));

const ACTION_REDUCERS = Object.freeze({
  [ACTION_TOOL]: (state, { tool }) => ({ ...state, tool }),
  [ACTION_UNDO]: stepHistory(undo),
  [ACTION_REDO]: stepHistory(redo),
  [ACTION_SAVE]: (state) => state,
  [ACTION_LEVEL_DOWN]: stepLevel(LEVEL_DOWN),
  [ACTION_LEVEL_UP]: stepLevel(LEVEL_UP),
  [ACTION_ENTITY_NUDGE]: editEntity((session, { tileI, tileJ }) => moveSelection(session, { tileI, tileJ })),
  [ACTION_ENTITY_RAISE]: editEntity((session, { tileK }) => moveSelection(session, { tileK })),
  [ACTION_ENTITY_DELETE]: editEntity(deleteSelection),
  [ACTION_ENTITY_CLONE]: editEntity(cloneSelection),
  [ACTION_SELECTION_CLEAR]: clearSelection,
});

/*
  A click on an entity in a list of a panel selects it, with the Entities tool. The entity must be drawn.
*/
const selectEntity = (state, { ref }) => {
  if (state.scene === null || state.gesture !== null) {
    return state;
  }

  if (findEntity(listVisibleEntities(state), ref) === null) {
    return { ...state, notice: `Cannot select ${ref.kind} ${ref.index}: it is not shown. Show its kind and its level first.` };
  }

  return { ...state, selection: toRef(ref), tool: TOOL_ENTITIES, notice: NO_TEXT };
};

const setKindShown = (state, { kind, isShown }) => {
  const hiddenKinds = new Set(state.display.hiddenKinds);

  if (isShown) {
    hiddenKinds.delete(kind);
  } else {
    hiddenKinds.add(kind);
  }

  return { ...state, display: { ...state.display, hiddenKinds } };
};

const describeSave = ({ mapName, levelName }) =>
  `Saved ${[mapName, levelName].filter((name) => name !== null).join(" and ")} to ${SAVE_FOLDER}`;

// A save that ends after the user loaded a different scene changes nothing
const markSceneSaved = (state, { scene, state: savedState, names }) => {
  if (scene !== state.scene) {
    return state;
  }

  return { ...state, history: markSaved(state.history, savedState), saveNote: describeSave(names) };
};

const EVENT_REDUCERS = Object.freeze({
  [EVENT_SCENE]: startScene,
  [EVENT_HOVER]: (state, { point }) => ({ ...state, hoverPoint: point }),
  [EVENT_POINTER_DOWN]: pressPointer,
  [EVENT_POINTER_MOVE]: movePointer,
  [EVENT_POINTER_UP]: releasePointer,
  [EVENT_ACTION]: (state, { action }, context) => ACTION_REDUCERS[action.type](state, action, context),
  [EVENT_SELECT_TILE]: (state, { tileNumber }) => ({ ...state, selectedTile: tileNumber }),
  [EVENT_KIND_SHOWN]: setKindShown,
  [EVENT_HELP_TOGGLE]: (state) => ({ ...state, isHelpOpen: !state.isHelpOpen }),
  [EVENT_HELP_CLOSE]: (state) => ({ ...state, isHelpOpen: false }),
  [EVENT_SAVED]: markSceneSaved,
  [EVENT_FIELD]: editEntity(setSelectionField),
  [EVENT_WEAPON_GIVE]: editEntity(giveSelectionWeapon),
  [EVENT_WEAPON_REMOVE]: editEntity(removeSelectionWeapon),
  [EVENT_OBJECTIVE_TARGET]: editEntity(retargetObjective),
  [EVENT_ENTITY_SELECT]: selectEntity,
  [EVENT_SCRIPTS_SHOWN]: (state, { isShown }) => ({ ...state, showsAllScripts: isShown }),
});

// An entity that is not drawn, or that an undo removed, cannot stay selected
const dropHiddenSelection = (state) => {
  const isVisible = state.scene !== null && findEntity(listVisibleEntities(state), state.selection) !== null;

  return isVisible || state.selection === null ? state : { ...state, selection: null };
};

const planSaveEffect = (state) => {
  const plan = planSave(state.history);
  const names = { mapName: plan.map ? state.scene.mapName : null, levelName: plan.level ? state.scene.levelName : null };

  return { type: EFFECT_SAVE, scene: state.scene, state: state.history.present, plan, names };
};

// The view goes to an entity that a click in a panel selected
const planCentreEffect = (newState, { ref }) => {
  const entity = isSameRef(newState.selection, ref) ? findEntity(listCurrentEntities(newState), ref) : null;

  return entity === null ? NO_EFFECTS : [{ type: EFFECT_CENTRE, position: toPosition(entity) }];
};

/*
  The work that is not a change of the state: a save writes files, the page must know which files a save wrote,
  and the view moves to an entity
*/
const listEffects = (state, event, newState) => {
  const isSave = event.type === EVENT_ACTION && event.action.type === ACTION_SAVE && state.history !== null;

  if (isSave) {
    return [planSaveEffect(state)];
  }

  if (event.type === EVENT_ENTITY_SELECT) {
    return planCentreEffect(newState, event);
  }

  return event.type === EVENT_SAVED && newState !== state ? [{ type: EFFECT_SAVED, names: event.names }] : NO_EFFECTS;
};

/*
  The state machine of the editor: (state, event, context) -> { state, effects }. It has no DOM and draws nothing.
  An event is plain data { type, ... } with one of the EVENT_* types:
    scene { scene }, hover { point }, pointer-down { point, button, isSpaceDown }, pointer-move { point },
    pointer-up, action { action } (an action of shortcuts.js), select-tile { tileNumber },
    kind-shown { kind, isShown }, help-toggle, help-close, saved { scene, state, names },
    field { field, value }, weapon-give { subtype }, weapon-remove { index }, objective-target { index },
    entity-select { ref }, scripts-shown { isShown }.
  The points are world points. An effect is { type: "save", scene, state, plan, names }, { type: "saved", names } or
  { type: "centre", position }.
*/
export const updateEditor = (state, event, context) => {
  const newState = dropHiddenSelection(EVENT_REDUCERS[event.type](state, event, context));

  return { state: newState, effects: listEffects(state, event, newState) };
};
