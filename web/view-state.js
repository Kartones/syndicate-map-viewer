import { ZOOM_LEVELS } from "./constants.js";

const MIN_ZOOM = ZOOM_LEVELS[0];
const HALF_PIXEL = 0.5;
const PERCENT = 100;

export const ZOOM_IN = 1;
export const ZOOM_OUT = -1;

export const ZOOM_ACTION_IN = "in";
export const ZOOM_ACTION_OUT = "out";
export const ZOOM_ACTION_FIT = "fit";

const ZOOM_ACTIONS_BY_KEY = new Map([
  ["+", ZOOM_ACTION_IN],
  ["=", ZOOM_ACTION_IN],
  ["-", ZOOM_ACTION_OUT],
  ["0", ZOOM_ACTION_FIT],
]);

export const GESTURE_PAN = "pan";
export const GESTURE_EDIT = "edit";

const MAIN_BUTTON = 0;
const PAN_BUTTONS = [1, 2];

/*
  What a pointer press starts: a pan, an edit with the active tool, or nothing (null).
  The space key and the middle and right buttons pan also when an edit tool is active.
*/
export const gestureForPointer = ({ button, isSpaceDown, isEditToolActive }) => {
  if (PAN_BUTTONS.includes(button)) {
    return GESTURE_PAN;
  }

  if (button !== MAIN_BUTTON) {
    return null;
  }

  return isEditToolActive && !isSpaceDown ? GESTURE_EDIT : GESTURE_PAN;
};

export const zoomActionForKey = (key) => ZOOM_ACTIONS_BY_KEY.get(key) ?? null;

export const formatZoom = (zoom) => `${zoom * PERCENT}%`;

const parseNumber = (value) => {
  if (value === null || value.trim() === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
};

const parseZoom = (value) => {
  const zoom = parseNumber(value);

  return ZOOM_LEVELS.includes(zoom) ? zoom : null;
};

export const parseViewParams = (search) => {
  const params = new URLSearchParams(search);

  return {
    game: params.get("game"),
    map: params.get("map"),
    palette: params.get("palette"),
    zoom: parseZoom(params.get("zoom")),
    x: parseNumber(params.get("x")),
    y: parseNumber(params.get("y")),
    tool: params.get("tool"),
  };
};

export const fitZoom = (bounds, viewport) => {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const fits = (zoom) => width * zoom <= viewport.width && height * zoom <= viewport.height;

  return ZOOM_LEVELS.findLast(fits) ?? MIN_ZOOM;
};

export const stepZoom = (zoom, direction) => {
  const index = ZOOM_LEVELS.indexOf(zoom) + Math.sign(direction);
  const clampedIndex = Math.min(Math.max(index, 0), ZOOM_LEVELS.length - 1);

  return ZOOM_LEVELS[clampedIndex];
};

// The position on one axis, or the middle of the bounds for a position that is farther from them than their own size
const startOnAxis = (position, min, max) => {
  const size = max - min;
  const isNear = position !== null && position >= min - size && position <= max + size;

  return isNear ? position : (min + max) / 2;
};

export const createInitialView = (params, bounds, viewport) => ({
  x: startOnAxis(params.x, bounds.minX, bounds.maxX),
  y: startOnAxis(params.y, bounds.minY, bounds.maxY),
  zoom: params.zoom ?? fitZoom(bounds, viewport),
});

export const panView = (view, deltaX, deltaY) => ({
  x: view.x - deltaX / view.zoom,
  y: view.y + deltaY / view.zoom,
  zoom: view.zoom,
});

/*
  pointer in CSS pixels from the top left of the viewport. The world has one unit for each source pixel and y pointing up.
*/
export const screenToWorld = (view, pointer, viewport) => ({
  x: view.x + (pointer.x - viewport.width / 2) / view.zoom,
  y: view.y - (pointer.y - viewport.height / 2) / view.zoom,
});

export const zoomAtPoint = (view, zoom, pointer, viewport) => {
  const fromCentreX = pointer.x - viewport.width / 2;
  const fromCentreY = pointer.y - viewport.height / 2;

  return {
    x: view.x + fromCentreX / view.zoom - fromCentreX / zoom,
    y: view.y - fromCentreY / view.zoom + fromCentreY / zoom,
    zoom,
  };
};

/*
  With nearest filtering a sample exactly on the edge between two source pixels picks one of them at random.
  Move the centre so that buffer pixel centres never sit on such an edge:
  - magnified (scale >= 1): source pixel edges match buffer pixel edges
  - minified (scale < 1): buffer pixel centres match source pixel centres
*/
const snapAxis = (center, bufferSize, scale) => {
  const halfExtent = bufferSize / (2 * scale);
  const firstSampleOffset = HALF_PIXEL / scale - halfExtent;
  const cell = Math.min(1, 1 / scale);
  const firstSample = center + firstSampleOffset;
  const snappedSample = (Math.round(firstSample / cell - HALF_PIXEL) + HALF_PIXEL) * cell;

  return snappedSample - firstSampleOffset;
};

export const snapViewToPixels = (view, bufferSize, scale) => ({
  x: snapAxis(view.x, bufferSize.width, scale),
  y: snapAxis(view.y, bufferSize.height, scale),
  zoom: view.zoom,
});
