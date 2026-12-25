import { projectPosition } from "./projection.js";

/*
  The lines and the markers that the viewer draws over the map, as plain arrays for the graphics card.
  An overlay is { lines, markers, rings } with positions in entity units and colours as [red, green, blue] from 0 to 1:
    lines    [{ from, to, color }]    a line between two positions
    markers  [{ position, color }]    a filled diamond, for a step of a script
    rings    [{ position, color }]    the outline of a larger diamond with a line up, for the target of an objective
  The result is { lines, fills }, each one { positions, colors, count }: 3 numbers for each point, and count points.
  lines holds pairs of points and fills holds triangles.
*/
export const MARKER_HALF_WIDTH = 8;
export const MARKER_HALF_HEIGHT = 4;

const RING_HALF_WIDTH = 24;
const RING_HALF_HEIGHT = 12;
const PIN_HEIGHT = 32;
const OVERLAY_Z = 0;
export const OVERLAY_ITEM_SIZE = 3;

// The corners of a diamond around a world point: left, top, right, bottom
const diamondCorners = ({ x, y }, halfWidth, halfHeight) => [
  { x: x - halfWidth, y },
  { x, y: y + halfHeight },
  { x: x + halfWidth, y },
  { x, y: y - halfHeight },
];

const markerTriangles = (centre) => {
  const [left, top, right, bottom] = diamondCorners(centre, MARKER_HALF_WIDTH, MARKER_HALF_HEIGHT);

  return [left, top, right, left, right, bottom];
};

const ringSegments = (centre) => {
  const [left, top, right, bottom] = diamondCorners(centre, RING_HALF_WIDTH, RING_HALF_HEIGHT);

  return [left, top, top, right, right, bottom, bottom, left, centre, { x: centre.x, y: centre.y + PIN_HEIGHT }];
};

const toArrays = (coloredPoints) => ({
  positions: new Float32Array(coloredPoints.flatMap(({ point }) => [point.x, point.y, OVERLAY_Z])),
  colors: new Float32Array(coloredPoints.flatMap(({ color }) => color)),
  count: coloredPoints.length,
});

const withColor = (points, color) => points.map((point) => ({ point, color }));

export const buildOverlayGeometry = ({ lines, markers, rings }, map) => {
  const toWorld = (position) => projectPosition(position, map);

  return {
    lines: toArrays([
      ...lines.flatMap(({ from, to, color }) => withColor([toWorld(from), toWorld(to)], color)),
      ...rings.flatMap(({ position, color }) => withColor(ringSegments(toWorld(position)), color)),
    ]),
    fills: toArrays(markers.flatMap(({ position, color }) => withColor(markerTriangles(toWorld(position)), color))),
  };
};
