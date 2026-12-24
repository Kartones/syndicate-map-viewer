import { assert } from "../utils/assert.js";
import { NUM_TILES } from "../constants.js";
import { Map } from "./map.js";

const isBelow = (value, size) => Number.isInteger(value) && value >= 0 && value < size;

export const isInsideMap = (map, { x, y, z }) =>
  isBelow(x, map.xSize) && isBelow(y, map.ySize) && isBelow(z, map.zSize);

const columnIndexOf = (map, { x, z }) => x + z * map.xSize;

export const getTile = (map, position) => map.tilesData[columnIndexOf(map, position)][position.y];

/*
  Returns a new map with one tile changed. The new map shares the stacks of the other columns with the old map,
  and the changed column gets its own copy of the stack, so no other column and no older map changes.
*/
export const setTile = (map, position, tileNumber) => {
  const { x, y, z } = position;

  assert(isInsideMap(map, position), `Position ${x}, ${y}, ${z} is outside the map`);
  assert(isBelow(tileNumber, NUM_TILES), `Expected a tile number below ${NUM_TILES}, got ${tileNumber}`);

  if (getTile(map, position) === tileNumber) {
    return map;
  }

  const columnIndex = columnIndexOf(map, position);
  const tilesData = map.tilesData.with(columnIndex, map.tilesData[columnIndex].with(y, tileNumber));

  return new Map(map.xSize, map.ySize, map.zSize, tilesData);
};
