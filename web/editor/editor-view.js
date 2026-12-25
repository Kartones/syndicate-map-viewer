import { findHiddenReason } from "../../parsers/game-drawing.js";
import { checkDelete } from "../../parsers/game-edit.js";
import { readViewLimits } from "../../parsers/game-info.js";
import { formatLevelSlice } from "../display-options.js";
import { NO_SELECTION_REASON } from "../hints.js";
import { toTileRect } from "../view-limits.js";
import {
  OPTION_VIEW_LIMITS,
  buildSession,
  currentState,
  describeShownPanelOverlay,
  listCurrentEntities,
  listDrawnScripts,
  reportOf,
  showsPosition,
} from "./editor-state.js";
import { checkCloneNear, describeCloneSlot, describeLock, formatSlotUsage } from "./entity-tools.js";
import { canRedo, canUndo, isDirty } from "./history.js";
import { formatEntityInfo, formatHoverInfo, formatTileLabel } from "./hover-info.js";
import { describeOverlay } from "./level-overlay.js";
import { describeReport } from "./level-report.js";
import { listMinimapMarks, mergeOverlays } from "./panel-overlays.js";
import { describePanels } from "./panels.js";
import { HIT_ENTITY, HIT_TILE } from "./picking.js";
import { findTool } from "./tools.js";

const NO_TEXT = "";
const NO_ENTITIES = Object.freeze([]);
const NO_SELECTION_ACTIONS = Object.freeze({ cloneReason: NO_SELECTION_REASON, deleteReason: NO_SELECTION_REASON, cloneNote: null });
const INFO_SEPARATOR = " | ";
const NO_OVERLAY = Object.freeze({ lines: NO_ENTITIES, markers: NO_ENTITIES, rings: NO_ENTITIES });

const describeHistory = ({ history, saveNote }) => ({
  canUndo: history !== null && canUndo(history),
  canRedo: history !== null && canRedo(history),
  canSave: history !== null,
  isDirty: history !== null && isDirty(history),
  saveNote,
});

const EMPTY_SCENE_VIEW = Object.freeze({
  map: null,
  entities: NO_ENTITIES,
  highlight: null,
  highlights: NO_ENTITIES,
  selectedEntity: null,
  hoverInfo: NO_TEXT,
  selectionInfo: NO_TEXT,
  levelSlice: NO_TEXT,
  entityActions: NO_SELECTION_ACTIONS,
  panels: null,
  overlay: NO_OVERLAY,
  viewLimits: null,
  minimapMarks: NO_ENTITIES,
  report: null,
});

const describeHover = (state, session, { map, level }, tileTypes) => {
  const tool = findTool(state.gesture?.toolId ?? state.tool);
  const hit = state.hoverPoint === null ? null : tool.pick(session);
  const pickedTile = hit?.kind === HIT_TILE ? hit.tile : null;
  const lock = hit?.kind === HIT_ENTITY ? describeLock(level, state.scene.map, hit.entity) : null;
  const hiddenReason = hit?.kind === HIT_ENTITY ? findHiddenReason(map, hit.entity) : null;

  const highlight = pickedTile === null ? null : tool.highlightTile(session.pickMap, pickedTile, state.selectedTile);

  return {
    hoverInfo: formatHoverInfo(hit, tileTypes, lock, hiddenReason),
    highlight,
    highlights: tool.preview(session) ?? (highlight === null ? NO_ENTITIES : [highlight]),
  };
};

// map is the map as it is now: a tile 4 hides the entities that are in it
const describeSelection = (entity, level, map) => {
  if (entity === null) {
    return { selectionInfo: NO_TEXT, entityActions: NO_SELECTION_ACTIONS };
  }

  const info = formatEntityInfo(entity, describeLock(level, map, entity), findHiddenReason(map, entity));
  const cloneReason = checkCloneNear(level, map, entity);
  const cloneNote = cloneReason === null ? describeCloneSlot(level, entity) : null;
  const parts = [`Selected: ${info}`, formatSlotUsage(level, entity.kind), ...(cloneNote === null ? [] : [cloneNote])];

  return {
    selectionInfo: parts.join(INFO_SEPARATOR),
    entityActions: { cloneReason, deleteReason: checkDelete(level, entity), cloneNote },
  };
};

// The panels are built one time for a level, a selection, a map and an open panel: a move of the pointer changes none
let shownPanels = { key: [], panels: null };

const describePanelsOnce = (key, describe) => {
  if (key.length !== shownPanels.key.length || key.some((part, position) => part !== shownPanels.key[position])) {
    shownPanels = { key, panels: describe() };
  }

  return shownPanels.panels;
};

// A map with no level has no panel, no overlay and no view limits
const describeLevel = (state, { map, level }, context, tileTypes) => {
  if (level === null) {
    return { panels: null, overlay: NO_OVERLAY, viewLimits: null, minimapMarks: NO_ENTITIES };
  }

  const viewLimits = state.viewOptions[OPTION_VIEW_LIMITS] ? toTileRect(readViewLimits(level)) : null;
  const { selection, openPanel, scene } = state;
  const key = [level, map, scene, openPanel, selection?.kind, selection?.index];

  return {
    panels: describePanelsOnce(key, () =>
      describePanels(level, selection, scene.animation, map, { openPanel, tileTypes, loaded: scene.level })
    ),
    overlay: mergeOverlays([
      describeOverlay(level, listDrawnScripts(state), selection, showsPosition(state), viewLimits),
      describeShownPanelOverlay(state, context),
    ]),
    viewLimits,
    minimapMarks: listMinimapMarks(level, openPanel),
  };
};

const describeScene = (state, context, tileTypes) => {
  const current = currentState(state);
  const { map, level } = current;
  const session = buildSession(state, context);

  return {
    map,
    entities: listCurrentEntities(state),
    selectedEntity: session.selectedEntity,
    levelSlice: formatLevelSlice(state.display.maxLevel, state.scene.map),
    ...describeHover(state, session, current, tileTypes),
    ...describeSelection(session.selectedEntity, level, map),
    ...describeLevel(state, current, context, tileTypes),
    report: state.isReportOpen ? describeReport(reportOf(state, context)) : null,
  };
};

/*
  What the page shows for a state of the editor (editor-state.js), as plain data. The controller gives each part to
  the viewer and to the DOM. tileTypes is the parsed COL01.DAT, or null.
    tool, selectedTile, selectedTileLabel, display, showsAllScripts, isHelpOpen, notice
    map, entities            what the viewer draws, with the change of a gesture that is not released yet
    highlight                the tile image to highlight, or null
    highlights               each tile image to highlight: the preview of the tool, or the one of highlight
    selectedEntity           the selected entity, or null
    hoverInfo, selectionInfo, levelSlice    the texts of the status bars and of the level slice
    history                  { canUndo, canRedo, canSave, isDirty, saveNote }
    entityActions            { cloneReason, deleteReason, cloneNote }: a reason is null when the action is possible,
                             and cloneNote is a text about the slot of the copy, or null
    panels                   what the panels show (see panels.js), or null with no level
    overlay                  the lines and the markers of the scripts and the objectives (see level-overlay.js)
    viewLimits               the rectangle of the view limits for the minimap (see view-limits.js), or null
    minimapMarks             the pedestrians to mark on the minimap (see panel-overlays.js)
    viewOptions              { walkable, animate, limits, hidden }: what the viewer and the editor add to the picture
    report                   what the check report shows (see level-report.js), or null while it is closed
*/
export const describeEditor = (state, context, tileTypes) => ({
  tool: state.tool,
  selectedTile: state.selectedTile,
  selectedTileLabel: formatTileLabel(state.selectedTile, tileTypes),
  display: state.display,
  showsAllScripts: state.showsAllScripts,
  viewOptions: state.viewOptions,
  isHelpOpen: state.isHelpOpen,
  notice: state.notice,
  history: describeHistory(state),
  ...(state.scene === null ? EMPTY_SCENE_VIEW : describeScene(state, context, tileTypes)),
});
