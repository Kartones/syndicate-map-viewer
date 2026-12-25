import { projectPosition } from "./projection.js";

/*
  The lines and the markers that the viewer draws over the map, as plain arrays for the graphics card.
  An overlay is { lines, markers, rings } with positions in entity units and colours as [red, green, blue] from 0 to 1:
    lines    [{ from, to, color, isOnTop, width }]    a line between two positions. width is optional, in source pixels
    markers  [{ position, color, isOnTop }]    a filled diamond, for a step of a script
    rings    [{ position, color }]             the outline of a larger diamond with a line up, for the target of an objective
  The result is { fills }: { positions, colors, count } with 3 numbers for each point of a triangle, and count points.
  A line is a quad in its colour over a wider dark quad, so that it shows on each tile and at each zoom. The widths
  are in source pixels. The triangles are in paint order: the lines, then the markers, and the same for the parts
  with isOnTop after them.
*/
export const MARKER_HALF_WIDTH = 8;
export const MARKER_HALF_HEIGHT = 4;

const RING_HALF_WIDTH = 24;
const RING_HALF_HEIGHT = 12;
const PIN_HEIGHT = 32;
const LINE_WIDTH = 3;
const OUTLINE_EXTRA_WIDTH = 2;
const OUTLINE_COLOR = Object.freeze([0.05, 0.05, 0.05]);
export const OVERLAY_Z = 0;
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
  const pinTop = { x: centre.x, y: centre.y + PIN_HEIGHT };

  return [[left, top], [top, right], [right, bottom], [bottom, left], [centre, pinTop]];
};

// The two triangles of a line of the given width between two world points, or nothing for a line with no length
const lineTriangles = ([from, to], width) => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);

  if (length === 0) {
    return [];
  }

  const sideX = (-(to.y - from.y) / length) * (width / 2);
  const sideY = ((to.x - from.x) / length) * (width / 2);
  const shift = ({ x, y }, sign) => ({ x: x + sideX * sign, y: y + sideY * sign });

  return [shift(from, 1), shift(to, 1), shift(to, -1), shift(from, 1), shift(to, -1), shift(from, -1)];
};

const withColor = (points, color) => points.map((point) => ({ point, color }));

const toArrays = (coloredPoints) => ({
  positions: new Float32Array(coloredPoints.flatMap(({ point }) => [point.x, point.y, OVERLAY_Z])),
  colors: new Float32Array(coloredPoints.flatMap(({ color }) => color)),
  count: coloredPoints.length,
});

// One layer: the dark quads of its lines, the lines in their colour, then the markers
const layerPoints = (segments, markers) => [
  ...segments.flatMap(({ ends, width }) => withColor(lineTriangles(ends, width + OUTLINE_EXTRA_WIDTH), OUTLINE_COLOR)),
  ...segments.flatMap(({ ends, color, width }) => withColor(lineTriangles(ends, width), color)),
  ...markers.flatMap(({ point, color }) => withColor(markerTriangles(point), color)),
];

const isOnLayer = (isOnTop) => (part) => Boolean(part.isOnTop) === isOnTop;

export const buildOverlayGeometry = ({ lines, markers, rings }, map) => {
  const toWorld = (position) => projectPosition(position, map);
  const segments = [
    ...lines.map(({ from, to, color, isOnTop, width = LINE_WIDTH }) => ({ ends: [toWorld(from), toWorld(to)], color, isOnTop, width })),
    ...rings.flatMap(({ position, color }) => ringSegments(toWorld(position)).map((ends) => ({ ends, color, width: LINE_WIDTH }))),
  ];
  const points = markers.map(({ position, color, isOnTop }) => ({ point: toWorld(position), color, isOnTop }));

  return {
    fills: toArrays([false, true].flatMap((isOnTop) => layerPoints(segments.filter(isOnLayer(isOnTop)), points.filter(isOnLayer(isOnTop))))),
  };
};
