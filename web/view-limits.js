import { ENTITY_UNITS_PER_TILE } from "./constants.js";

/*
  The limits of the view position of a level (see readViewLimits in parsers/game-info.js) as a rectangle on the
  ground of the map. FreeSynd divides the numbers of the file by 2 to get tiles. The game does not scroll the view
  outside these limits, and the visible area is larger than the rectangle by the size of the screen.
*/
const VIEW_UNITS_PER_TILE = 2;
const GROUND = 0;
const LIMITS_COLOR = Object.freeze([0.45, 1, 0.45]);

// In source pixels: one pixel of the window at the smallest zoom, where the whole rectangle is in the window
const LIMITS_LINE_WIDTH = 8;

/*
  The rectangle of the limits in tiles: { minX, minZ, maxX, maxZ }, where x is a column and z is a row
*/
export const toTileRect = ({ minX, minY, maxX, maxY }) => ({
  minX: minX / VIEW_UNITS_PER_TILE,
  minZ: minY / VIEW_UNITS_PER_TILE,
  maxX: maxX / VIEW_UNITS_PER_TILE,
  maxZ: maxY / VIEW_UNITS_PER_TILE,
});

const toPosition = (x, z) => ({ tileI: x * ENTITY_UNITS_PER_TILE, tileJ: z * ENTITY_UNITS_PER_TILE, tileK: GROUND });

const listCorners = ({ minX, minZ, maxX, maxZ }) => [
  toPosition(minX, minZ),
  toPosition(maxX, minZ),
  toPosition(maxX, maxZ),
  toPosition(minX, maxZ),
];

/*
  The 4 sides of the rectangle as lines of an overlay (see web/overlay-geometry.js), or no line without a rectangle
*/
export const describeLimitLines = (rect) => {
  if (rect === null) {
    return [];
  }

  const corners = listCorners(rect);

  return corners.map((from, index) => ({
    from,
    to: corners[(index + 1) % corners.length],
    color: LIMITS_COLOR,
    isOnTop: false,
    width: LIMITS_LINE_WIDTH,
  }));
};

/*
  The rectangle on the minimap, in pixels: { left, top, width, height }. scale is the number of pixels of one column.
*/
export const toMinimapRect = ({ minX, minZ, maxX, maxZ }, scale) => ({
  left: minX * scale,
  top: minZ * scale,
  width: (maxX - minX) * scale,
  height: (maxZ - minZ) * scale,
});
