import { assertLevel, assertTileNumber, chooseEraseTile } from "./map-edit.js";
import { Map } from "./map.js";

/*
  Edits of many columns of a map in one step: the fill of a rectangle and the copy of a block of columns.
  A rectangle is { minX, maxX, minZ, maxZ } in columns, with both ends inside it.
  A block is { xSize, zSize, stacks }: the whole stacks of a rectangle of columns, row after row.
*/
export const rectBetween = (a, b) => ({
  minX: Math.min(a.x, b.x),
  maxX: Math.max(a.x, b.x),
  minZ: Math.min(a.z, b.z),
  maxZ: Math.max(a.z, b.z),
});

export const clampRect = ({ minX, maxX, minZ, maxZ }, map) => ({
  minX: Math.max(minX, 0),
  maxX: Math.min(maxX, map.xSize - 1),
  minZ: Math.max(minZ, 0),
  maxZ: Math.min(maxZ, map.zSize - 1),
});

export const listRectColumns = ({ minX, maxX, minZ, maxZ }) =>
  Array.from({ length: Math.max(maxZ - minZ + 1, 0) }, (_, row) =>
    Array.from({ length: Math.max(maxX - minX + 1, 0) }, (_, column) => ({ x: minX + column, z: minZ + row }))
  ).flat();

const isSameStack = (a, b) => a.every((tileNumber, level) => tileNumber === b[level]);

/*
  Returns a new map where stackOf(x, z, stack) replaces the stack of each column of the rectangle. The other columns
  are shared with the old map. Returns the same map when no stack changes.
*/
const replaceStacks = (map, rect, stackOf) => {
  const tilesData = map.tilesData.slice();
  let isChanged = false;

  listRectColumns(clampRect(rect, map)).forEach(({ x, z }) => {
    const index = x + z * map.xSize;
    const stack = stackOf(x, z, tilesData[index]);

    if (!isSameStack(stack, tilesData[index])) {
      tilesData[index] = stack;
      isChanged = true;
    }
  });

  return isChanged ? new Map(map.xSize, map.ySize, map.zSize, tilesData) : map;
};

export const fillRect = (map, rect, level, tileNumber) => {
  assertLevel(map, level);
  assertTileNumber(tileNumber);

  return replaceStacks(map, rect, (x, z, stack) => stack.with(level, tileNumber));
};

/*
  Erases one level of each column of the rectangle: each column gets the tile of chooseEraseTile (map-edit.js)
*/
export const eraseRect = (map, rect, level, eraseTile, openAirTile) => {
  assertLevel(map, level);
  [eraseTile, openAirTile].forEach(assertTileNumber);

  return replaceStacks(map, rect, (x, z, stack) => stack.with(level, chooseEraseTile(map, { x, y: level, z }, eraseTile, openAirTile)));
};

export const copyBlock = (map, rect) => {
  const { minX, maxX, minZ, maxZ } = clampRect(rect, map);

  return {
    xSize: maxX - minX + 1,
    zSize: maxZ - minZ + 1,
    stacks: listRectColumns({ minX, maxX, minZ, maxZ }).map(({ x, z }) => map.tilesData[x + z * map.xSize]),
  };
};

const blockRect = (block, origin) => ({
  minX: origin.x,
  maxX: origin.x + block.xSize - 1,
  minZ: origin.z,
  maxZ: origin.z + block.zSize - 1,
});

const blockStack = (block, origin, x, z) => block.stacks[x - origin.x + (z - origin.z) * block.xSize];

/*
  Returns a new map with the stacks of the block, where origin { x, z } is the column of the top left column of the
  block. The part of the block that is outside the map is dropped.
*/
export const stampBlock = (map, block, origin) =>
  replaceStacks(map, blockRect(block, origin), (x, z) => blockStack(block, origin, x, z));

/*
  The tiles that a stamp of the block at origin writes, as { x, y, z, tileNumber }: the ones inside the map, at or
  below maxLevel, that are not in emptyTiles
*/
export const listBlockTiles = (block, origin, mapSize, emptyTiles, maxLevel) =>
  listRectColumns(clampRect(blockRect(block, origin), mapSize)).flatMap(({ x, z }) =>
    blockStack(block, origin, x, z)
      .map((tileNumber, y) => ({ x, y, z, tileNumber }))
      .filter(({ y, tileNumber }) => y <= maxLevel && !emptyTiles.has(tileNumber))
  );
