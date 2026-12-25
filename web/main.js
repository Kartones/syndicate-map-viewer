import { NUM_COLORS_INGAME } from "../constants.js";
import { parseTileTypes } from "../parsers/col-parser.js";
import { parsePalette } from "../parsers/palette-parser.js";
import { parseTiles } from "../parsers/tile-parser.js";
import { TILES_FILE_NAME, TILE_TYPES_FILE_NAME } from "./constants.js";
import { fetchDataFile, fetchEditedFile, fetchFileList, saveEditedFile } from "./data-loader.js";
import { createEditor, createEditorContext } from "./editor/editor.js";
import { createEditorUi } from "./editor/editor-ui.js";
import { createPanelsUi } from "./editor/panels-ui.js";
import { createReportPanel } from "./editor/report-panel-ui.js";
import { ACTION_TOOL } from "./editor/shortcuts.js";
import { findTool } from "./editor/tools.js";
import { createHelpPanel } from "./help-panel.js";
import { createToolHints } from "./hints.js";
import { applyControlHints } from "./hints-ui.js";
import { createTilePalette } from "./editor/tile-palette.js";
import { createLatestOnly } from "./latest-only.js";
import { planLevelPalette } from "./level-palette.js";
import { loadTogether } from "./load-together.js";
import { averageTileColors } from "./minimap.js";
import { createMinimap } from "./minimap-ui.js";
import { editedSource, parseSource } from "./file-source.js";
import { createSceneLoader } from "./scene-loader.js";
import { loadSpriteData } from "./sprite-data.js";
import { createToolbar } from "./toolbar.js";
import { parseViewParams } from "./view-state.js";
import { createViewer } from "./viewer.js";

const NO_STATUS = "";
const NO_NOTICE = "";
const NO_LEVEL = "";
const DISCARD_QUESTION = "There are unsaved changes. Discard them?";

const canvas = document.querySelector("#viewport");
const runLatestPalette = createLatestOnly();
const runLatestScene = createLatestOnly();
const loadScene = createSceneLoader({ fetchDataFile, fetchEditedFile, loadSpriteData });

const app = { files: null, viewer: null, toolbar: null, editor: null, shownSelection: null };

const showError = (error) => {
  console.error(error);
  app.toolbar.showStatus(error.message);
};

const loadPalette = async (paletteName) =>
  parsePalette(await fetchDataFile(paletteName), NUM_COLORS_INGAME);

const loadSelectedPalette = () => loadPalette(app.toolbar.getSelection().palette);

const loadSelectedScene = () => loadScene(app.toolbar.getSelection(), app.files.maps);

// The editor works without the tile types: the hover information then has no type name
const loadTileTypes = async () => {
  try {
    return parseTileTypes(await fetchDataFile(TILE_TYPES_FILE_NAME));
  } catch {
    return null;
  }
};

const showPalette = async (load = loadSelectedPalette) => {
  const outcome = await runLatestPalette(load);

  if (outcome.isLatest) {
    app.viewer.setPalette(outcome.value);
  }
};

// notice is a text about the new scene for the notice bar of the editor
const showScene = async ({ viewParams, notice = NO_NOTICE, load = loadSelectedScene }) => {
  const outcome = await runLatestScene(load);

  if (!outcome.isLatest) {
    return;
  }

  app.toolbar.setMap(outcome.value.mapSource);
  app.toolbar.showStatus(NO_STATUS);
  app.viewer.setScene(outcome.value, viewParams);
  app.editor.setScene(outcome.value, notice);
  app.shownSelection = app.toolbar.getSelection();
};

// The new scene and its palette appear in one frame, so the sprite atlas is painted one time
const showSceneAndPalette = async ({ viewParams, notice }) => {
  const [paletteLoad, sceneLoad] = loadTogether([loadSelectedPalette(), loadSelectedScene()]);

  await Promise.all([showPalette(() => paletteLoad), showScene({ viewParams, notice, load: () => sceneLoad })]);
};

const canLeaveScene = () => !app.editor.isDirty() || window.confirm(DISCARD_QUESTION);

/*
  A change of the Map or Level selector loads a different scene. With unsaved changes the user must confirm it,
  and a refusal puts the selectors back. showSelection() completes the selection and shows its scene.
*/
const changeScene = (showSelection) => {
  if (!canLeaveScene()) {
    return app.toolbar.setSelection(app.shownSelection);
  }

  showSelection().catch(showError);
};

// The level stays when the new map is the original or the edited copy of the map of the level
const showSelectedMap = () => {
  const { name } = parseSource(app.toolbar.getSelection().map);

  if (name !== app.editor.getMapName()) {
    app.toolbar.clearLevel();
  }

  return showScene({});
};

/*
  Selects the palette that the game uses for the selected level (level-palette.js) and returns the notice about it.
  The selector stays free: the user can select a different palette afterwards.
*/
const selectLevelPalette = () => {
  const { level, palette } = app.toolbar.getSelection();
  const plan = planLevelPalette(level, app.files.palettes, palette, app.shownSelection?.level ?? null);

  app.toolbar.setPalette(plan.palette);

  return plan.notice;
};

const showSelectedLevel = () => {
  const { palette } = app.toolbar.getSelection();
  const notice = selectLevelPalette();
  const isSamePalette = app.toolbar.getSelection().palette === palette;

  return isSamePalette ? showScene({ notice }) : showSceneAndPalette({ notice });
};

/*
  The edited copies are now on the disk, and the editor holds the same data: show each written copy as the
  selected map or level. A name is null for a file that the save did not write.
*/
const handleSaved = async ({ mapName, levelName }) => {
  const { map, level } = app.toolbar.getSelection();

  app.files = await fetchFileList();
  app.toolbar.setMapOptions(app.files, mapName === null ? map : editedSource(mapName));
  app.toolbar.setLevelOptions(app.files, levelName === null ? level ?? NO_LEVEL : editedSource(levelName));
  app.toolbar.showStatus(NO_STATUS);
  app.shownSelection = app.toolbar.getSelection();
};

const warnAboutUnsavedChanges = (event) => {
  if (app.editor?.isDirty()) {
    event.preventDefault();
    event.returnValue = true;
  }
};

const createEditorParts = (tiles, tileTypes) => {
  const context = createEditorContext(tiles, tileTypes);
  const toolHints = createToolHints(context);
  const tilePalette = createTilePalette({ onSelect: (tileNumber) => app.editor.selectTile(tileNumber) });
  const helpPanel = createHelpPanel({
    toolHints,
    onToggle: () => app.editor.toggleHelp(),
    onClose: () => app.editor.closeHelp(),
  });
  const ui = createEditorUi({
    toolHints,
    onAction: (action) => app.editor.handleAction(action),
    onKindToggle: (kind, isShown) => app.editor.setKindShown(kind, isShown),
    onScriptsToggle: (isShown) => app.editor.setScriptsShown(isShown),
    onViewOption: (option, isOn) => app.editor.setViewOption(option, isOn),
    onGoTo: (text) => app.editor.goTo(text),
    canShowWalkable: tileTypes !== null,
  });
  const reportPanel = createReportPanel({
    onClose: () => app.editor.closeReport(),
    onSelect: (ref) => app.editor.selectEntity(ref),
  });
  const minimap = createMinimap({ onNavigate: (position) => app.viewer.centreOn(position) });
  const panels = createPanelsUi({
    onField: (field, value) => app.editor.setField(field, value),
    onGiveWeapon: (subtype) => app.editor.giveWeapon(subtype),
    onRemoveWeapon: (index) => app.editor.removeWeapon(index),
    onEdit: (edit) => app.editor.editLevel(edit),
    onArm: (edit) => app.editor.armEdit(edit),
    onSelectEntity: (ref) => app.editor.selectEntity(ref),
    onShowPlace: (position) => app.editor.showPlace(position),
    onPanel: (panel) => app.editor.openPanel(panel),
  });

  const showView = (view, viewport) => {
    app.toolbar.setZoom(view.zoom);
    minimap.setView(view, viewport);
  };
  const showTileAtlas = (atlas) => {
    tilePalette.setAtlas(atlas);
    minimap.setTileColors(averageTileColors(atlas));
  };

  app.viewer = createViewer(canvas, tiles, {
    tileTypes,
    onViewChange: showView,
    onTileAtlasChange: showTileAtlas,
    onStatus: (text) => app.toolbar.showStatus(text),
  });
  app.editor = createEditor({
    viewer: app.viewer,
    ui,
    panels,
    tilePalette,
    helpPanel,
    reportPanel,
    minimap,
    context,
    saveFile: saveEditedFile,
    confirm: (question) => window.confirm(question),
    onSaved: (names) => handleSaved(names).catch(showError),
    onError: showError,
  });
};

// The address can name the tool to start with, for example ?tool=fill
const selectToolOfAddress = (toolId) => {
  if (findTool(toolId) !== undefined) {
    app.editor.handleAction({ type: ACTION_TOOL, tool: toolId });
  }
};

const start = async () => {
  applyControlHints();
  app.toolbar = createToolbar({
    onMapChange: () => changeScene(showSelectedMap),
    onPaletteChange: () => showPalette().catch(showError),
    onLevelChange: () => changeScene(showSelectedLevel),
    onZoomAction: (action) => app.viewer?.applyZoomAction(action),
  });

  const params = parseViewParams(window.location.search);
  const [files, tilesBytes, tileTypes] = await Promise.all([
    fetchFileList(),
    fetchDataFile(TILES_FILE_NAME),
    loadTileTypes(),
  ]);

  app.files = files;
  app.toolbar.setFiles(files, params);

  // A palette that the address names wins over the palette of the level
  const paletteNotice = files.palettes.includes(params.palette) ? NO_NOTICE : selectLevelPalette();

  createEditorParts(parseTiles(tilesBytes), tileTypes);
  selectToolOfAddress(params.tool);
  window.addEventListener("beforeunload", warnAboutUnsavedChanges);

  await showSceneAndPalette({ viewParams: params, notice: paletteNotice });
};

start().catch(showError);
