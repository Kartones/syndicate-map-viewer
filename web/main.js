import { NUM_COLORS_INGAME } from "../constants.js";
import { parsePalette } from "../parsers/palette-parser.js";
import { parseTiles } from "../parsers/tile-parser.js";
import { TILES_FILE_NAME } from "./constants.js";
import { fetchDataFile, fetchFileList } from "./data-loader.js";
import { createLatestOnly } from "./latest-only.js";
import { createSceneLoader } from "./scene-loader.js";
import { loadSpriteData } from "./sprite-data.js";
import { createToolbar } from "./toolbar.js";
import { parseViewParams } from "./view-state.js";
import { createViewer } from "./viewer.js";

const NO_STATUS = "";

const canvas = document.querySelector("#viewport");
const runLatestPalette = createLatestOnly();
const runLatestScene = createLatestOnly();
const loadScene = createSceneLoader({ fetchDataFile, loadSpriteData });

const app = { files: null, viewer: null, toolbar: null };

const showError = (error) => {
  console.error(error);
  app.toolbar.showStatus(error.message);
};

const loadPalette = async (paletteName) =>
  parsePalette(await fetchDataFile(paletteName), NUM_COLORS_INGAME);

const showPalette = async () => {
  const { palette } = app.toolbar.getSelection();
  const outcome = await runLatestPalette(() => loadPalette(palette));

  if (outcome.isLatest) {
    app.viewer.setPalette(outcome.value);
  }
};

const showScene = async (viewParams) => {
  const outcome = await runLatestScene(() => loadScene(app.toolbar.getSelection(), app.files.maps));

  if (!outcome.isLatest) {
    return;
  }

  app.toolbar.setMap(outcome.value.mapName);
  app.toolbar.showStatus(NO_STATUS);
  app.viewer.setScene(outcome.value, viewParams);
};

const handleMapChange = () => {
  app.toolbar.clearLevel();
  showScene().catch(showError);
};

const start = async () => {
  app.toolbar = createToolbar({
    onMapChange: handleMapChange,
    onPaletteChange: () => showPalette().catch(showError),
    onLevelChange: () => showScene().catch(showError),
    onZoomAction: (action) => app.viewer?.applyZoomAction(action),
  });

  const params = parseViewParams(window.location.search);
  const [files, tilesBytes] = await Promise.all([fetchFileList(), fetchDataFile(TILES_FILE_NAME)]);

  app.files = files;
  app.toolbar.setFiles(files, params);
  app.viewer = createViewer(canvas, parseTiles(tilesBytes), {
    onViewChange: (view) => app.toolbar.setZoom(view.zoom),
  });

  await Promise.all([showPalette(), showScene(params)]);
};

start().catch(showError);
