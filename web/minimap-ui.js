import { filterEntities } from "./display-options.js";
import { buildMinimapImage, listEntityDots, listMinimapMarks, toMapPosition, viewportOutline } from "./minimap.js";
import { toMinimapRect } from "./view-limits.js";

// CSS pixels for one column of the map
const SCALE = 2;
const REDRAW_DELAY_MS = 100;
const OUTLINE_COLOR = "#fff";
const LIMITS_COLOR = "#73ff73";

// A line of 1 pixel is sharp when it goes through the centres of the pixels
const HALF_PIXEL = 0.5;
const MARK_SIZE = 3 * SCALE;
const MARK_OUTLINE_COLOR = "#000";
const COLOR_RANGE = 255;
const DOT_COLORS = Object.freeze({ pedestrian: "#ffe633", vehicle: "#4dd9ff", object: "#ff8c1a", weapon: "#ff40d9" });

const canvas = document.querySelector("#minimap-canvas");

const toImageCanvas = ({ width, height, data }) => {
  const imageCanvas = new OffscreenCanvas(width, height);

  imageCanvas.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);

  return imageCanvas;
};

/*
  The minimap of the page, from the data of minimap.js. onNavigate(position) follows a click or a drag, with the
  position { tileI, tileJ, tileK } of the pointer on the map. A change is drawn at most one time in 100 ms.
*/
export const createMinimap = ({ onNavigate }) => {
  const context = canvas.getContext("2d");
  const shown = { map: null, entities: [], display: null, viewLimits: null, marks: [], tileColors: null, view: null, viewport: null };
  let mapImage = null;
  let redrawTimer = null;

  const drawDots = () => {
    listEntityDots(filterEntities(shown.entities, shown.display, shown.map)).forEach(({ x, z, kind }) => {
      context.fillStyle = DOT_COLORS[kind];
      context.fillRect(x * SCALE, z * SCALE, SCALE, SCALE);
    });
  };

  const toCssColor = (color) => `rgb(${color.map((part) => Math.round(part * COLOR_RANGE)).join(", ")})`;

  // A mark is larger than a dot and has its own colour, for example the colour of a computer player
  const drawMarks = () => {
    listMinimapMarks(shown.marks).forEach(({ x, z, color }) => {
      const left = x * SCALE - (MARK_SIZE - SCALE) / 2;
      const top = z * SCALE - (MARK_SIZE - SCALE) / 2;

      context.fillStyle = MARK_OUTLINE_COLOR;
      context.fillRect(left - 1, top - 1, MARK_SIZE + 2, MARK_SIZE + 2);
      context.fillStyle = toCssColor(color);
      context.fillRect(left, top, MARK_SIZE, MARK_SIZE);
    });
  };

  const drawViewLimits = () => {
    const { left, top, width, height } = toMinimapRect(shown.viewLimits, SCALE);

    context.strokeStyle = LIMITS_COLOR;
    context.strokeRect(Math.floor(left) + HALF_PIXEL, Math.floor(top) + HALF_PIXEL, Math.round(width), Math.round(height));
  };

  const drawOutline = () => {
    const corners = viewportOutline(shown.view, shown.viewport, shown.map);

    context.strokeStyle = OUTLINE_COLOR;
    context.beginPath();
    corners.forEach(({ x, z }) => context.lineTo(x * SCALE, z * SCALE));
    context.closePath();
    context.stroke();
  };

  const draw = () => {
    redrawTimer = null;

    if (shown.map === null || shown.tileColors === null) {
      return;
    }

    mapImage ??= toImageCanvas(buildMinimapImage(shown.map, shown.tileColors, shown.display.maxLevel));
    canvas.width = shown.map.xSize * SCALE;
    canvas.height = shown.map.zSize * SCALE;
    context.imageSmoothingEnabled = false;
    context.drawImage(mapImage, 0, 0, canvas.width, canvas.height);
    drawDots();
    drawMarks();

    if (shown.viewLimits !== null) {
      drawViewLimits();
    }

    if (shown.view !== null) {
      drawOutline();
    }
  };

  const scheduleDraw = () => {
    redrawTimer ??= setTimeout(draw, REDRAW_DELAY_MS);
  };

  const navigate = (event) => {
    if (shown.map !== null) {
      onNavigate(toMapPosition({ x: event.offsetX / SCALE, z: event.offsetY / SCALE }, shown.map));
    }
  };

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    navigate(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (canvas.hasPointerCapture(event.pointerId)) {
      navigate(event);
    }
  });

  // A new map, a new level slice and new colours need a new image of the map. The entities do not.
  // viewLimits is the rectangle of the view limits in tiles (see view-limits.js), or null.
  const setContent = ({ map, entities, display, viewLimits = null, marks = [] }) => {
    if (map !== shown.map || display.maxLevel !== shown.display?.maxLevel) {
      mapImage = null;
    }

    Object.assign(shown, { map, entities, display, viewLimits, marks });
    scheduleDraw();
  };

  const setTileColors = (tileColors) => {
    shown.tileColors = tileColors;
    mapImage = null;
    scheduleDraw();
  };

  // view is { x, y, zoom } and viewport is { width, height } of the main view, in CSS pixels
  const setView = (view, viewport) => {
    Object.assign(shown, { view, viewport });
    scheduleDraw();
  };

  return { setContent, setTileColors, setView };
};
