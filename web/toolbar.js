import { listSourceOptions } from "./file-source.js";
import { ZOOM_ACTION_FIT, ZOOM_ACTION_IN, ZOOM_ACTION_OUT, formatZoom } from "./view-state.js";

const NO_LEVEL_VALUE = "";
const NO_LEVEL_LABEL = "No level (tiles only)";

const mapSelect = document.querySelector("#map-select");
const paletteSelect = document.querySelector("#palette-select");
const levelSelect = document.querySelector("#level-select");
const zoomLabel = document.querySelector("#zoom-label");
const statusLabel = document.querySelector("#status");

const ZOOM_BUTTONS = [
  ["#zoom-out", ZOOM_ACTION_OUT],
  ["#zoom-in", ZOOM_ACTION_IN],
  ["#zoom-fit", ZOOM_ACTION_FIT],
];

const fillSelect = (select, options, preferredValue) => {
  const values = options.map((option) => option.value);

  select.replaceChildren(...options.map(({ label, value }) => new Option(label, value)));
  select.value = values.includes(preferredValue) ? preferredValue : values[0];
};

const toOption = (name) => ({ label: name, value: name });

const listMapOptions = (files) => listSourceOptions(files.maps, files.editedMaps);

const listLevelOptions = (files) => [
  { label: NO_LEVEL_LABEL, value: NO_LEVEL_VALUE },
  ...listSourceOptions(files.games, files.editedGames),
];

export const createToolbar = ({ onMapChange, onPaletteChange, onLevelChange, onZoomAction }) => {
  mapSelect.addEventListener("change", onMapChange);
  paletteSelect.addEventListener("change", onPaletteChange);
  levelSelect.addEventListener("change", onLevelChange);

  ZOOM_BUTTONS.forEach(([selector, action]) =>
    document.querySelector(selector).addEventListener("click", () => onZoomAction(action))
  );

  const setFiles = (files, preferred) => {
    fillSelect(mapSelect, listMapOptions(files), preferred.map);
    fillSelect(paletteSelect, files.palettes.map(toOption), preferred.palette);
    fillSelect(levelSelect, listLevelOptions(files), preferred.game);
  };

  const getSelection = () => ({
    map: mapSelect.value,
    palette: paletteSelect.value,
    level: levelSelect.value === NO_LEVEL_VALUE ? null : levelSelect.value,
  });

  const setSelection = ({ map, level }) => {
    mapSelect.value = map;
    levelSelect.value = level ?? NO_LEVEL_VALUE;
  };

  return {
    setFiles,
    setMapOptions: (files, mapSource) => fillSelect(mapSelect, listMapOptions(files), mapSource),
    setLevelOptions: (files, levelSource) => fillSelect(levelSelect, listLevelOptions(files), levelSource),
    getSelection,
    setSelection,
    setMap: (mapName) => { mapSelect.value = mapName; },
    setPalette: (paletteName) => { paletteSelect.value = paletteName; },
    clearLevel: () => { levelSelect.value = NO_LEVEL_VALUE; },
    setZoom: (zoom) => { zoomLabel.textContent = formatZoom(zoom); },
    showStatus: (message) => { statusLabel.textContent = message; },
  };
};
