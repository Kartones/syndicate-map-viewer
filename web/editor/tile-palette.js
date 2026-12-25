import { NUM_TILES } from "../../constants.js";
import { CONTROL_HINTS, hasTransparentTileHint, transparentTileHint } from "../hints.js";
import { tileAtlasRect } from "../tile-atlas.js";
import { PALETTE_GRID_SIZE, paletteCellRect, paletteTileAt } from "./palette-grid.js";

const BACKGROUND_COLOR = "#1b1f2a";
const SELECTION_COLOR = "#ff40d9";
const SELECTION_LINE_WIDTH = 2;
const MARK_COLOR = "#9fb4d9";
const MARK_FONT = "11px sans-serif";
const MARK_INSET = 0.5;
const PALETTE_HINT = CONTROL_HINTS["tile-palette-canvas"].hint;

const canvas = document.querySelector("#tile-palette-canvas");
const selectedLabel = document.querySelector("#selected-tile-label");

const toAtlasCanvas = (atlas) => {
  const atlasCanvas = new OffscreenCanvas(atlas.width, atlas.height);
  const pixels = new Uint8ClampedArray(atlas.data.buffer, atlas.data.byteOffset, atlas.data.length);

  atlasCanvas.getContext("2d").putImageData(new ImageData(pixels, atlas.width, atlas.height), 0, 0);

  return atlasCanvas;
};

// The canvas can be shown at a different size than its pixel grid
const toGridPoint = (event) => ({
  x: (event.offsetX * canvas.width) / canvas.clientWidth,
  y: (event.offsetY * canvas.height) / canvas.clientHeight,
});

/*
  The panel with the 256 tiles in the colours of the tile atlas. onSelect(tileNumber) follows a click on a tile.
*/
export const createTilePalette = ({ onSelect }) => {
  const context = canvas.getContext("2d");
  let atlasCanvas = null;
  let selectedTile = null;

  canvas.width = PALETTE_GRID_SIZE.width;
  canvas.height = PALETTE_GRID_SIZE.height;

  const drawTile = (tileNumber) => {
    const [sourceX, sourceY, sourceWidth, sourceHeight] = tileAtlasRect(tileNumber);
    const { x, y, width, height } = paletteCellRect(tileNumber);

    context.drawImage(atlasCanvas, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  };

  // A transparent tile has no picture: its cell shows its number, and its hint tells what the game code does with it
  const drawMark = (tileNumber) => {
    const { x, y, width, height } = paletteCellRect(tileNumber);

    context.strokeStyle = MARK_COLOR;
    context.lineWidth = 1;
    context.strokeRect(x + MARK_INSET, y + MARK_INSET, width - 1, height - 1);
    context.fillStyle = MARK_COLOR;
    context.font = MARK_FONT;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(tileNumber), x + width / 2, y + height / 2);
  };

  const drawSelection = () => {
    const { x, y, width, height } = paletteCellRect(selectedTile);
    const inset = SELECTION_LINE_WIDTH / 2;

    context.strokeStyle = SELECTION_COLOR;
    context.lineWidth = SELECTION_LINE_WIDTH;
    context.strokeRect(x + inset, y + inset, width - SELECTION_LINE_WIDTH, height - SELECTION_LINE_WIDTH);
  };

  const draw = () => {
    context.fillStyle = BACKGROUND_COLOR;
    context.fillRect(0, 0, canvas.width, canvas.height);

    if (atlasCanvas !== null) {
      Array.from({ length: NUM_TILES }, (_, tileNumber) => drawTile(tileNumber));
      Array.from({ length: NUM_TILES }, (_, tileNumber) => tileNumber).filter(hasTransparentTileHint).forEach(drawMark);
    }

    if (selectedTile !== null) {
      drawSelection();
    }
  };

  const tileAtEvent = (event) => {
    const { x, y } = toGridPoint(event);

    return paletteTileAt(x, y);
  };

  canvas.addEventListener("click", (event) => {
    const tileNumber = tileAtEvent(event);

    if (tileNumber !== null) {
      onSelect(tileNumber);
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    const tileNumber = tileAtEvent(event);

    canvas.title = tileNumber === null ? PALETTE_HINT : `${transparentTileHint(tileNumber) ?? `Tile ${tileNumber}.`} ${PALETTE_HINT}`;
  });

  const setAtlas = (atlas) => {
    atlasCanvas = toAtlasCanvas(atlas);
    draw();
  };

  const setSelected = (tileNumber, label) => {
    selectedTile = tileNumber;
    selectedLabel.textContent = label;
    draw();
  };

  return { setAtlas, setSelected };
};
