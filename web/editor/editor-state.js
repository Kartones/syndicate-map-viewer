import { isInsideMap } from "../../entities/map-edit.js";
import { REASON_BORDER, isBorderTile } from "../../parsers/game-edit.js";
import { ENTITY_UNITS_PER_LEVEL, ENTITY_UNITS_PER_TILE } from "../constants.js";
import { filterEntities, isPositionShown, splitByGameDrawing, stepMaxLevel } from "../display-options.js";
import { listLevelEntities } from "../level-entities.js";
import { GESTURE_EDIT, gestureForPointer } from "../view-state.js";
import {
  cloneSelection,
  deleteSelection,
  giveSelectionWeapon,
  moveSelection,
  removeSelectionWeapon,
  setSelectionField,
} from "./entity-actions.js";
import { findEntity, isSameRef } from "./entity-tools.js";
import { parseGoTo } from "./go-to.js";
import { commit, createHistory, markSaved, redo, undo } from "./history.js";
import { planLevelEdit } from "./level-edits.js";
import { listShownScripts, listStepMarkers } from "./level-overlay.js";
import { buildReport, needsAttention, saveConfirmation } from "./level-report.js";
import { PANEL_ENTITY, describePanelOverlay } from "./panel-overlays.js";
import { pickTile } from "./picking.js";
import { planSave } from "./save-plan.js";
import {
  ACTION_CHECK,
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
import { TOOL_BLOCK, TOOL_ENTITIES, TOOL_INSPECT, findTool } from "./tools.js";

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
export const EVENT_ENTITY_SELECT = "entity-select";
export const EVENT_SCRIPTS_SHOWN = "scripts-shown";
export const EVENT_VIEW_OPTION = "view-option";
export const EVENT_GO_TO = "go-to";
export const EVENT_REPORT_CLOSE = "report-close";
export const EVENT_LEVEL_EDIT = "level-edit";
export const EVENT_EDIT_ARM = "edit-arm";
export const EVENT_PANEL_OPEN = "panel-open";
export const EVENT_PLACE_SHOW = "place-show";

export const OPTION_WALKABLE = "walkable";
export const OPTION_ANIMATE = "animate";
export const OPTION_VIEW_LIMITS = "limits";
export const OPTION_HIDDEN = "hidden";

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
const GROUND_LEVEL = 0;
const HALF_TILE = ENTITY_UNITS_PER_TILE / 2;
const GO_TO_HELP = "type a column and a row such as 64,48, or an entity such as pedestrian 8";
const REASON_NO_ENTITY = "the level has no such entity";
const NOTICE_ARMED = "Click a tile of the map to set the position. Escape cancels.";
const NOTICE_NO_TILE = "No tile is under the pointer. Click a tile of the map to set the position. Escape cancels.";
const NO_OVERLAY = Object.freeze({ lines: NO_ENTITIES, markers: NO_ENTITIES, rings: NO_ENTITIES });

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
  clipboard     the block of columns that the Block tool copied (entities/map-block.js), or null
  display       { maxLevel, hiddenKinds }: the level slice and the hidden entity kinds
  showsAllScripts   true when the editor draws the script of each pedestrian, not only of the selected one
  viewOptions   { walkable, animate, limits, hidden }: true when the viewer tints the floors, when it plays the
                animations, when the editor draws the view limits of the level and when the viewer draws the
                entities that the game does not draw
  isReportOpen  true while the check report is open
  openPanel     the id of the panel that shows (see panel-overlays.js)
  armedEdit     null, or an edit of level-edits.js that the next click on the map sends with its position
  hoverPoint    the world point under the pointer, or null
  notice        the reason of the last refused edit, or a text about the scene that the page loaded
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
    clipboard: null,
    display: { maxLevel: Infinity, hiddenKinds: new Set() },
    showsAllScripts: false,
    viewOptions: { [OPTION_WALKABLE]: false, [OPTION_ANIMATE]: false, [OPTION_VIEW_LIMITS]: false, [OPTION_HIDDEN]: true },
    isReportOpen: false,
    openPanel: PANEL_ENTITY,
    armedEdit: null,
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
  The entities that are drawn: the editor can pick and select only these. Without the hidden option the editor
  hides the entities that the game does not draw, like the game.
*/
export const listVisibleEntities = (state) => {
  const shown = filterEntities(listCurrentEntities(state), state.display, state.scene.map);

  return state.viewOptions[OPTION_HIDDEN] ? shown : splitByGameDrawing(shown, currentState(state).map).drawn;
};

/*
  The scripts that the editor draws over the map (see level-overlay.js)
*/
export const listDrawnScripts = (state) => {
  const { level } = currentState(state);

  return level === null ? NO_SCRIPTS : listShownScripts(level, state.selection, state.showsAllScripts);
};

/*
  Tells if the level slice shows a position { tileK } of the level
*/
export const showsPosition = (state) => (position) => isPositionShown(position, state.display.maxLevel, state.scene.map);

/*
  What an edit of level-edits.js can read: the selection, the map as it is now, the animation tables and the tile types
*/
const buildEditContext = (state, context) => ({
  selection: state.selection,
  map: currentState(state).map,
  animation: state.scene.animation ?? null,
  tileTypes: context.tileTypes ?? null,
});

/*
  What the panels add to the overlay of the map (see panel-overlays.js), without the parts that the level slice hides
*/
export const describeShownPanelOverlay = (state, context) => {
  const { level } = currentState(state);

  return level === null ? NO_OVERLAY : describePanelOverlay(level, state.openPanel, buildEditContext(state, context), showsPosition(state));
};

/*
  What a tool or an entity action can read. context is { tileOpacity, eraseTile, openAirTile, emptyTiles, tileTypes }
  of the loaded tile set.
  pickMap is the map as it was at the start of the gesture, so that a tool does not pick on its own changes.
  stepMarkers are the markers of the drawn scripts that the level slice shows, which the Entities tool picks and drags.
  editMarkers are the markers of the panels that carry an edit: a drag sends that edit with the new position.
  planEdit(level, edit) gives the result of an edit of level-edits.js.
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
    clipboard: state.clipboard,
    visibleEntities,
    selectedEntity: findEntity(visibleEntities, state.selection),
    stepMarkers: listStepMarkers(listDrawnScripts(state), showsPosition(state)),
    editMarkers: describeShownPanelOverlay(state, context).markers.filter(({ edit }) => edit !== undefined),
    planEdit: (level, edit) => planLevelEdit(level, edit, buildEditContext(state, context)),
  };
};

/*
  What a press of the pointer starts in this state: a pan of the view or an edit with the active tool (view-state.js).
  press is { button, isSpaceDown }. A press during a gesture stays an edit, so that the release ends that gesture.
*/
export const gestureForPress = (state, press) =>
  state.gesture === null ? gestureForPointer({ ...press, isEditToolActive: findTool(state.tool).isEditTool }) : GESTURE_EDIT;

const toRef = (entity) => (entity === null ? null : { kind: entity.kind, index: entity.index });

const toPosition = ({ tileI, tileJ, tileK }) => ({ tileI, tileJ, tileK });

// A patch of a tool can name the selection with a parsed entity
const applyPatch = (state, patch) => ({
  ...state,
  ...patch,
  ...("selection" in patch ? { selection: toRef(patch.selection) } : {}),
});

// A copied block holds whole stacks, so it fits only a map with the same number of levels
const fitsMap = (clipboard, map) => clipboard !== null && clipboard.stacks.every((stack) => stack.length === map.ySize);

// notice is a text about the new scene, for example about its palette
const startScene = (state, { scene, notice = NO_TEXT }) => {
  const highestLevel = scene.map.ySize - 1;
  const keepsSlice = scene.mapName === state.scene?.mapName;

  return {
    ...state,
    scene,
    history: createHistory({ map: scene.map, level: scene.level }),
    gesture: null,
    selection: null,
    armedEdit: null,
    clipboard: fitsMap(state.clipboard, scene.map) ? state.clipboard : null,
    notice,
    saveNote: NO_TEXT,
    display: { ...state.display, maxLevel: keepsSlice ? Math.min(state.display.maxLevel, highestLevel) : highestLevel },
  };
};

const canEditLevel = (state) => state.scene !== null && state.gesture === null && state.history.present.level !== null;

// The notice of an armed edit goes away with the edit
const disarm = (state) => (state.armedEdit === null ? state : { ...state, armedEdit: null, notice: NO_TEXT });

// The save note stays until the history changes
const withHistory = (state, history) => (history === state.history ? state : { ...state, history, saveNote: NO_TEXT });

// One edit of the level is one undo step. A refused edit changes nothing but the notice, which gives the reason.
const applyLevelEdit = (state, edit, context) => {
  const { present } = state.history;
  const { level, reason, verb, selection } = planLevelEdit(present.level, edit, buildEditContext(state, context));

  if (reason !== null) {
    return { ...state, notice: `Cannot ${verb}: ${reason}` };
  }

  if (level === present.level) {
    return { ...state, notice: NO_TEXT };
  }

  return {
    ...state,
    notice: NO_TEXT,
    saveNote: NO_TEXT,
    history: commit(state.history, { ...present, level }),
    ...(selection === undefined ? {} : { selection: toRef(selection) }),
  };
};

const editLevel = (state, { edit }, context) => (canEditLevel(state) ? applyLevelEdit({ ...state, armedEdit: null }, edit, context) : state);

// The next click on the map gives the position of the edit. The Entities tool makes a press an edit, not a pan.
const armEdit = (state, { edit }) => (canEditLevel(state) ? { ...state, armedEdit: edit, tool: TOOL_ENTITIES, notice: NOTICE_ARMED } : state);

// An entity stands on the top of a tile: the centre of the column, one level above the tile
const topOfTile = ({ x, y, z }) => ({
  tileI: x * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileJ: z * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileK: (y + 1) * ENTITY_UNITS_PER_LEVEL,
});

const pressArmed = (state, point, context) => {
  const tile = pickTile(currentState(state).map, context.tileOpacity, point, state.display.maxLevel);

  if (tile === null) {
    return { ...state, notice: NOTICE_NO_TILE };
  }

  return applyLevelEdit({ ...state, armedEdit: null }, { ...state.armedEdit, position: topOfTile(tile) }, context);
};

const pressPointer = (state, { point, button, isSpaceDown, isShiftDown = false }, context) => {
  if (state.scene === null || state.gesture !== null || gestureForPress(state, { button, isSpaceDown }) !== GESTURE_EDIT) {
    return state;
  }

  if (state.armedEdit !== null) {
    return pressArmed(state, point, context);
  }

  return applyPatch(state, findTool(state.tool).press({ ...buildSession(state, context, point), isShiftDown }));
};

const movePointer = (state, { point }, context) => {
  if (state.gesture === null) {
    return state;
  }

  return applyPatch(state, findTool(state.gesture.toolId).drag(buildSession(state, context, point)));
};

const releasePointer = (state, event, context) => {
  if (state.gesture === null) {
    return state;
  }

  const patch = findTool(state.gesture.toolId).release(buildSession(state, context));
  const released = withHistory({ ...state, gesture: null }, commit(state.history, state.gesture.state));

  return applyPatch(released, patch);
};

const stepHistory = (step) => (state) => {
  if (state.history === null || state.gesture !== null) {
    return state;
  }

  return withHistory({ ...state, armedEdit: null, notice: NO_TEXT }, step(state.history));
};

const stepLevel = (delta) => (state) => {
  if (state.scene === null || state.gesture !== null) {
    return state;
  }

  return { ...state, display: { ...state.display, maxLevel: stepMaxLevel(state.display.maxLevel, delta, state.scene.map) } };
};

// The tool stays the same until the release, because the gesture belongs to it
const selectTool = (state, { tool }) => (state.gesture === null ? { ...disarm(state), tool } : state);

const isStamping = (state) => state.tool === TOOL_BLOCK && state.clipboard !== null;

// The Escape key closes the help first, then the check report. The next press drops an armed edit, leaves the stamp
// mode of the Block tool or clears the selection.
const clearSelection = (state) => {
  if (state.isHelpOpen) {
    return { ...state, isHelpOpen: false };
  }

  if (state.isReportOpen) {
    return { ...state, isReportOpen: false };
  }

  if (state.armedEdit !== null) {
    return disarm(state);
  }

  return isStamping(state) ? { ...state, clipboard: null } : { ...state, selection: null, notice: NO_TEXT };
};

const isEmptyPatch = (patch) => Object.keys(patch).length === 0;

// An edit that does nothing, for example with no selection, keeps an armed edit
const editEntity = (edit) => (state, action, context) => {
  if (state.scene === null) {
    return state;
  }

  const patch = edit(buildSession(state, context), action);

  return isEmptyPatch(patch) ? state : applyPatch(disarm(state), patch);
};

/*
  The check report of the level that the page shows (level-report.js), or null without a level.
  context.tileTypes is the parsed COL01.DAT, or null.
*/
export const reportOf = (state, context) =>
  buildReport(currentState(state), state.scene.level, context.tileTypes ?? null);

// A save writes the committed state, so it waits for the release of a gesture
const canSave = (state) => state.history !== null && state.gesture === null;

// A save runs the check. The report opens when the check finds an error or a warning.
const checkBeforeSave = (state, action, context) =>
  canSave(state) && needsAttention(reportOf(state, context)) ? { ...state, isReportOpen: true } : state;

const openReport = (state) => (state.scene === null ? state : { ...state, isReportOpen: true });

const ACTION_REDUCERS = Object.freeze({
  [ACTION_TOOL]: selectTool,
  [ACTION_UNDO]: stepHistory(undo),
  [ACTION_REDO]: stepHistory(redo),
  [ACTION_SAVE]: checkBeforeSave,
  [ACTION_CHECK]: openReport,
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
    return { ...disarm(state), notice: `Cannot select ${ref.kind} ${ref.index}: it is not shown. Show its kind and its level first.` };
  }

  return { ...disarm(state), selection: toRef(ref), tool: TOOL_ENTITIES, notice: NO_TEXT };
};

const describeMapSize = ({ xSize, ySize, zSize }) => `the map has ${xSize} columns, ${zSize} rows and ${ySize} levels`;

const centreOfColumn = ({ x, z, level }) => ({
  tileI: x * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileJ: z * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileK: (level ?? GROUND_LEVEL) * ENTITY_UNITS_PER_LEVEL,
});

// The view goes to a border column or row, and the notice tells that the place is not for entities
const describeBorder = ({ x, z }) =>
  isBorderTile({ column: x, row: z }) ? `Column ${x}, row ${z} is on the border of the map: ${REASON_BORDER}.` : NO_TEXT;

const resolveColumn = (state, column, text) => {
  const isInside = isInsideMap(state.scene.map, { x: column.x, y: column.level ?? GROUND_LEVEL, z: column.z });

  return isInside
    ? { position: centreOfColumn(column), notice: describeBorder(column) }
    : { notice: `Cannot go to ${text}: ${describeMapSize(state.scene.map)}.` };
};

const resolveEntity = (state, ref, text) =>
  findEntity(listCurrentEntities(state), ref) === null ? { notice: `Cannot go to ${text}: ${REASON_NO_ENTITY}.` } : { ref };

/*
  The place that the text of the Go to field names in this state: { position }, { ref } or { notice } with the
  reason of a refusal
*/
const resolveGoTo = (state, text) => {
  const place = parseGoTo(text);

  if (place === null) {
    return { notice: `Cannot go to "${text.trim()}": ${GO_TO_HELP}.` };
  }

  return place.ref === undefined ? resolveColumn(state, place.column, text.trim()) : resolveEntity(state, place.ref, text.trim());
};

const goTo = (state, { text }) => {
  if (state.scene === null || state.gesture !== null) {
    return state;
  }

  const { ref, notice = NO_TEXT } = resolveGoTo(state, text);

  return ref === undefined ? { ...disarm(state), notice } : selectEntity(state, { ref });
};

const setViewOption = (state, { option, isOn }) => ({ ...state, viewOptions: { ...state.viewOptions, [option]: isOn } });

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
  [EVENT_ENTITY_SELECT]: selectEntity,
  [EVENT_SCRIPTS_SHOWN]: (state, { isShown }) => ({ ...state, showsAllScripts: isShown }),
  [EVENT_VIEW_OPTION]: setViewOption,
  [EVENT_GO_TO]: goTo,
  [EVENT_REPORT_CLOSE]: (state) => ({ ...state, isReportOpen: false }),
  [EVENT_LEVEL_EDIT]: editLevel,
  [EVENT_EDIT_ARM]: armEdit,
  [EVENT_PANEL_OPEN]: (state, { panel }) => ({ ...state, openPanel: panel }),
  [EVENT_PLACE_SHOW]: (state) => state,
});

// An entity that is not drawn, or that an undo removed, cannot stay selected
const dropHiddenSelection = (state) => {
  const isVisible = state.scene !== null && findEntity(listVisibleEntities(state), state.selection) !== null;

  return isVisible || state.selection === null ? state : { ...state, selection: null };
};

const planSaveEffect = (state, context) => {
  const plan = planSave(state.history);
  const names = { mapName: plan.map ? state.scene.mapName : null, levelName: plan.level ? state.scene.levelName : null };
  const confirmation = saveConfirmation(reportOf(state, context));

  return { type: EFFECT_SAVE, scene: state.scene, state: state.history.present, plan, names, confirmation };
};

// The view goes to an entity that a click in a panel selected
const planCentreEffect = (newState, { ref }) => {
  const entity = isSameRef(newState.selection, ref) ? findEntity(listCurrentEntities(newState), ref) : null;

  return entity === null ? NO_EFFECTS : [{ type: EFFECT_CENTRE, position: toPosition(entity) }];
};

// The view goes to the place that the Go to field names
const planGoToEffect = (state, newState, { text }) => {
  if (state.scene === null || state.gesture !== null) {
    return NO_EFFECTS;
  }

  const { position, ref } = resolveGoTo(state, text);

  if (ref !== undefined) {
    return planCentreEffect(newState, { ref });
  }

  return position === undefined ? NO_EFFECTS : [{ type: EFFECT_CENTRE, position }];
};

/*
  The work that is not a change of the state: a save writes files, the page must know which files a save wrote,
  and the view moves to an entity or to a place
*/
const listEffects = (state, event, newState, context) => {
  const isSave = event.type === EVENT_ACTION && event.action.type === ACTION_SAVE && canSave(state);

  if (isSave) {
    return [planSaveEffect(state, context)];
  }

  if (event.type === EVENT_ENTITY_SELECT) {
    return planCentreEffect(newState, event);
  }

  if (event.type === EVENT_GO_TO) {
    return planGoToEffect(state, newState, event);
  }

  if (event.type === EVENT_PLACE_SHOW && state.scene !== null) {
    return [{ type: EFFECT_CENTRE, position: toPosition(event.position) }];
  }

  return event.type === EVENT_SAVED && newState !== state ? [{ type: EFFECT_SAVED, names: event.names }] : NO_EFFECTS;
};

/*
  The state machine of the editor: (state, event, context) -> { state, effects }. It has no DOM and draws nothing.
  An event is plain data { type, ... } with one of the EVENT_* types:
    scene { scene, notice }, hover { point }, pointer-down { point, button, isSpaceDown, isShiftDown }, pointer-move { point },
    pointer-up, action { action } (an action of shortcuts.js), select-tile { tileNumber },
    kind-shown { kind, isShown }, help-toggle, help-close, saved { scene, state, names },
    field { field, value }, weapon-give { subtype }, weapon-remove { index },
    entity-select { ref }, scripts-shown { isShown }, view-option { option, isOn }, go-to { text }, report-close,
    level-edit { edit }, edit-arm { edit }, panel-open { panel }, place-show { position }.
  An edit is an edit of level-edits.js, as { type, ...args }.
  The points are world points. An effect is { type: "save", scene, state, plan, names, confirmation },
  { type: "saved", names } or { type: "centre", position }. confirmation is the question to ask before the save,
  or null.
*/
export const updateEditor = (state, event, context) => {
  const newState = dropHiddenSelection(EVENT_REDUCERS[event.type](state, event, context));

  return { state: newState, effects: listEffects(state, event, newState, context) };
};
