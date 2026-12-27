import { assert } from "../utils/assert.js";
import { NUM_TILES } from "../constants.js";
import { Map } from "./map.js";

const isBelow = (value, size) => Number.isInteger(value) && value >= 0 && value < size;

export const isInsideMap = (map, { x, y, z }) =>
  isBelow(x, map.xSize) && isBelow(y, map.ySize) && isBelow(z, map.zSize);

export const assertLevel = (map, level) => assert(isBelow(level, map.ySize), `Expected a level below ${map.ySize}, got ${level}`);

export const assertTileNumber = (tileNumber) =>
  assert(isBelow(tileNumber, NUM_TILES), `Expected a tile number below ${NUM_TILES}, got ${tileNumber}`);

const columnIndexOf = (map, { x, z }) => x + z * map.xSize;

export const getTile = (map, position) => map.tilesData[columnIndexOf(map, position)][position.y];

const GROUND_LEVEL = 0;

/*
  The tile that an erase writes at a position. The code of the game treats two transparent tiles in different
  ways (see doc/level-file-research.md): tile 3 is open air, and tile 0 is a tile with no floor. In the 59 maps of
  the game, 99.9% of the tiles 3 have a tile 3 or the top of the map above them, and no tile 3 is at level 0. So the
  erase writes openAirTile when the tile above is openAirTile or the position is at the highest level, and not at
  level 0. In each other case it writes eraseTile, the tile with no floor.
*/
export const chooseEraseTile = (map, { x, y, z }, eraseTile, openAirTile) => {
  const isUnderOpenAir = y === map.ySize - 1 || getTile(map, { x, y: y + 1, z }) === openAirTile;

  return y > GROUND_LEVEL && isUnderOpenAir ? openAirTile : eraseTile;
};

/*
  Returns a new map with one tile changed. The new map shares the stacks of the other columns with the old map,
  and the changed column gets its own copy of the stack, so no other column and no older map changes.
*/
export const setTile = (map, position, tileNumber) => {
  const { x, y, z } = position;

  assert(isInsideMap(map, position), `Position ${x}, ${y}, ${z} is outside the map`);
  assertTileNumber(tileNumber);

  if (getTile(map, position) === tileNumber) {
    return map;
  }

  const columnIndex = columnIndexOf(map, position);
  const tilesData = map.tilesData.with(columnIndex, map.tilesData[columnIndex].with(y, tileNumber));

  return new Map(map.xSize, map.ySize, map.zSize, tilesData);
};
