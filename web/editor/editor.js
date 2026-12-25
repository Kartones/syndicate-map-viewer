import { serializeMap } from "../../parsers/map-writer.js";
import { findEmptyTiles } from "../tile-atlas.js";
import {
  EFFECT_CENTRE,
  EFFECT_SAVE,
  EFFECT_SAVED,
  EVENT_ACTION,
  EVENT_ENTITY_SELECT,
  EVENT_FIELD,
  EVENT_HELP_CLOSE,
  EVENT_HELP_TOGGLE,
  EVENT_HOVER,
  EVENT_KIND_SHOWN,
  EVENT_OBJECTIVE_TARGET,
  EVENT_POINTER_DOWN,
  EVENT_POINTER_MOVE,
  EVENT_POINTER_UP,
  EVENT_SAVED,
  EVENT_SCENE,
  EVENT_SCRIPTS_SHOWN,
  EVENT_SELECT_TILE,
  EVENT_WEAPON_GIVE,
  EVENT_WEAPON_REMOVE,
  createEditorState,
  gestureForPress,
  updateEditor,
} from "./editor-state.js";
import { describeEditor } from "./editor-view.js";
import { isDirty } from "./history.js";
import { buildTileOpacity } from "./picking.js";
import { findEraseTile } from "./tools/tile-tools.js";

const firstVisibleTile = (tiles, emptyTiles) => tiles.keys().find((tileNumber) => !emptyTiles.has(tileNumber)) ?? 0;

/*
  What the tools need from the loaded tile set: the opacity masks for picking, the tile that Erase writes and the
  fully transparent tiles
*/
export const createEditorContext = (tiles) => {
  const emptyTiles = findEmptyTiles(tiles);

  return {
    tileOpacity: buildTileOpacity(tiles),
    eraseTile: findEraseTile(emptyTiles),
    transparentTiles: [...emptyTiles].sort((a, b) => a - b),
    firstVisibleTile: firstVisibleTile(tiles, emptyTiles),
  };
};

/*
  The controller of the editor. It holds the state, gives each event to the state machine (editor-state.js) and shows
  the result (editor-view.js) through the viewer, ui, panels, tilePalette and helpPanel. It has no rule of its own.
  saveFile(name, bytes) writes an edited copy, onSaved({ mapName, levelName }) names the files that a save wrote
  (null for a file that it did not write) and onError(error) reports a failure.
*/
export const createEditor = ({ viewer, ui, panels, tilePalette, helpPanel, context, tileTypes, saveFile, onSaved, onError }) => {
  let state = createEditorState(context.firstVisibleTile);
  let shown = { map: null, entities: null, display: null, selectedTile: null, overlayKey: null };

  // The viewer and the palette draw again at each call, so they get only what changed
  const showScene = ({ map, entities, display, highlight, selectedEntity, overlay, overlayKey }) => {
    if (map !== null && map !== shown.map) {
      viewer.setMap(map);
    }

    if (map !== null && entities !== shown.entities) {
      viewer.setEntities(entities);
    }

    if (display !== shown.display) {
      viewer.setDisplay(display);
    }

    if (overlayKey !== shown.overlayKey) {
      viewer.setOverlay(overlay);
    }

    viewer.setHighlight(highlight);
    viewer.setSelectedEntity(selectedEntity);
  };

  const showControls = (view) => {
    if (view.selectedTile !== shown.selectedTile) {
      tilePalette.setSelected(view.selectedTile, view.selectedTileLabel);
    }

    ui.setTool(view.tool);
    ui.setHistoryState(view.history);
    ui.setEntityActions(view.entityActions);
    ui.setLevelSlice(view.levelSlice);
    ui.setHoverInfo(view.hoverInfo);
    ui.setSelectionInfo(view.selectionInfo);
    ui.setNotice(view.notice);
    ui.setScriptsShown(view.showsAllScripts);
    panels.setPanels(view.panels);
    helpPanel.setOpen(view.isHelpOpen);
  };

  // The overlay is plain data that the state machine builds again at each event: its text tells if it changed
  const show = () => {
    const described = describeEditor(state, context, tileTypes);
    const view = { ...described, overlayKey: JSON.stringify(described.overlay) };

    showScene(view);
    showControls(view);
    shown = view;
  };

  const writeFiles = async ({ scene, state: saved, plan, names }) => {
    if (plan.map) {
      await saveFile(scene.mapName, serializeMap(saved.map));
    }

    if (plan.level) {
      await saveFile(scene.levelName, saved.level);
    }

    dispatch({ type: EVENT_SAVED, scene, state: saved, names });
  };

  const effectRunners = {
    [EFFECT_SAVE]: (effect) => writeFiles(effect).catch(onError),
    [EFFECT_SAVED]: ({ names }) => onSaved(names),
    [EFFECT_CENTRE]: ({ position }) => viewer.centreOn(position),
  };

  function dispatch(event) {
    const result = updateEditor(state, event, context);

    state = result.state;
    show();
    result.effects.forEach((effect) => effectRunners[effect.type](effect));
  }

  /*
    Starts the editing of a loaded scene, which the viewer already draws, with no overlay yet
  */
  const setScene = (scene) => {
    shown = { ...shown, map: scene.map, overlayKey: null };
    dispatch({ type: EVENT_SCENE, scene });
  };

  viewer.setEditHandlers({
    gestureFor: (press) => gestureForPress(state, press),
    onHover: (point) => dispatch({ type: EVENT_HOVER, point }),
    onEditStart: (point, press) => dispatch({ type: EVENT_POINTER_DOWN, point, ...press }),
    onEditMove: (point) => dispatch({ type: EVENT_POINTER_MOVE, point }),
    onEditEnd: () => dispatch({ type: EVENT_POINTER_UP }),
  });
  show();

  return {
    setScene,
    handleAction: (action) => dispatch({ type: EVENT_ACTION, action }),
    selectTile: (tileNumber) => dispatch({ type: EVENT_SELECT_TILE, tileNumber }),
    setKindShown: (kind, isShown) => dispatch({ type: EVENT_KIND_SHOWN, kind, isShown }),
    setScriptsShown: (isShown) => dispatch({ type: EVENT_SCRIPTS_SHOWN, isShown }),
    setField: (field, value) => dispatch({ type: EVENT_FIELD, field, value }),
    giveWeapon: (subtype) => dispatch({ type: EVENT_WEAPON_GIVE, subtype }),
    removeWeapon: (index) => dispatch({ type: EVENT_WEAPON_REMOVE, index }),
    setObjectiveTarget: (index) => dispatch({ type: EVENT_OBJECTIVE_TARGET, index }),
    selectEntity: (ref) => dispatch({ type: EVENT_ENTITY_SELECT, ref }),
    toggleHelp: () => dispatch({ type: EVENT_HELP_TOGGLE }),
    closeHelp: () => dispatch({ type: EVENT_HELP_CLOSE }),
    isDirty: () => state.history !== null && isDirty(state.history),
    getMapName: () => state.scene?.mapName ?? null,
  };
};
