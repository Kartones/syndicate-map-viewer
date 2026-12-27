import { NUM_TILES } from "../constants.js";
import { BYTES_PER_TEXEL, ENTITY_UNITS_PER_TILE } from "./constants.js";
import { planePointAt } from "./projection.js";
import { tileAtlasRect } from "./tile-atlas.js";
import { screenToWorld } from "./view-state.js";

/*
  The data of the minimap: the map from above, with x to the right and z down, one pixel for each column.
*/
const OPAQUE_ALPHA = 255;
const MIN_OPAQUE_ALPHA = 128;
const GROUND_LEVEL = 0;
const COLOR_CHANNELS = 3;

const averageColor = (atlas, tileNumber) => {
  const [left, top, width, height] = tileAtlasRect(tileNumber);
  const sum = [0, 0, 0];
  let count = 0;

  for (let texel = 0; texel < width * height; texel++) {
    const start = ((top + Math.floor(texel / width)) * atlas.width + left + (texel % width)) * BYTES_PER_TEXEL;

    if (atlas.data[start + COLOR_CHANNELS] >= MIN_OPAQUE_ALPHA) {
      sum.forEach((_, channel) => { sum[channel] += atlas.data[start + channel]; });
      count++;
    }
  }

  return count === 0 ? null : sum.map((value) => Math.round(value / count));
};

/*
  The mean colour [red, green, blue] of the opaque texels of each tile of a tile atlas (web/tile-atlas.js), or null
  for a tile that is fully transparent
*/
export const averageTileColors = (atlas) => Array.from({ length: NUM_TILES }, (_, tileNumber) => averageColor(atlas, tileNumber));

const topColor = (column, tileColors, maxLevel) => {
  const level = column.findLastIndex((tileNumber, y) => y <= maxLevel && tileColors[tileNumber] !== null);

  return level < 0 ? [0, 0, 0] : tileColors[column[level]];
};

/*
  The image of the map: { width, height, data } with one RGBA pixel for each column, row after row, in the colour of
  the highest tile of the column, at or below maxLevel, that has a colour
*/
export const buildMinimapImage = (map, tileColors, maxLevel) => {
  const data = new Uint8ClampedArray(map.xSize * map.zSize * BYTES_PER_TEXEL);

  map.tilesData.forEach((column, index) => {
    data.set([...topColor(column, tileColors, maxLevel), OPAQUE_ALPHA], index * BYTES_PER_TEXEL);
  });

  return { width: map.xSize, height: map.zSize, data };
};

export const listEntityDots = (entities) =>
  entities.map(({ kind, tileI, tileJ }) => ({
    x: Math.floor(tileI / ENTITY_UNITS_PER_TILE),
    z: Math.floor(tileJ / ENTITY_UNITS_PER_TILE),
    kind,
  }));

/*
  The marks of the minimap: [{ x, z, color }] in columns, from marks with a position { tileI, tileJ } in entity units
  and a colour [red, green, blue] from 0 to 1
*/
export const listMinimapMarks = (marks) =>
  marks.map(({ position, color }) => ({
    x: Math.floor(position.tileI / ENTITY_UNITS_PER_TILE),
    z: Math.floor(position.tileJ / ENTITY_UNITS_PER_TILE),
    color,
  }));

/*
  The part of the ground plane that the window shows, as its 4 corners { x, z } in columns: top left, top right,
  bottom right and bottom left of the window. The view is isometric, so the shape is a diamond on the minimap.
  view is { x, y, zoom } and viewport is { width, height } in CSS pixels.
*/
export const viewportOutline = (view, viewport, map) =>
  [[0, 0], [viewport.width, 0], [viewport.width, viewport.height], [0, viewport.height]].map(([x, y]) =>
    planePointAt(map, screenToWorld(view, { x, y }, viewport), GROUND_LEVEL)
  );

const clamp = (value, max) => Math.min(Math.max(value, 0), max);

/*
  The position of a point { x, z } of the minimap, in columns, as { tileI, tileJ, tileK } on the ground and inside
  the map
*/
export const toMapPosition = ({ x, z }, map) => ({
  tileI: clamp(Math.round(x * ENTITY_UNITS_PER_TILE), map.xSize * ENTITY_UNITS_PER_TILE - 1),
  tileJ: clamp(Math.round(z * ENTITY_UNITS_PER_TILE), map.zSize * ENTITY_UNITS_PER_TILE - 1),
  tileK: GROUND_LEVEL,
});
