import { TILE_HEIGHT, TILE_WIDTH } from "../constants.js";
import { OFFSET_ITEM_SIZE, ROW_DEPTH_WEIGHT } from "./constants.js";
import { projectTile } from "./projection.js";
import { tileAtlasRect } from "./tile-atlas.js";

const EMPTY_BOUNDS = Object.freeze({ minX: 0, maxX: 0, minY: 0, maxY: 0 });

const collectVisibleTiles = (map, emptyTiles, maxLevel) => {
  const offsets = [];
  const rects = [];

  map.tilesData.forEach((column, columnIndex) => {
    const x = columnIndex % map.xSize;
    const z = Math.floor(columnIndex / map.xSize);

    column.forEach((tileNumber, y) => {
      if (y > maxLevel || emptyTiles.has(tileNumber)) {
        return;
      }

      offsets.push(...projectTile(map, x, y, z));
      rects.push(...tileAtlasRect(tileNumber));
    });
  });

  return { offsets, rects };
};

const computeMaxDepth = (map) => (map.xSize + map.zSize - 2) * ROW_DEPTH_WEIGHT + map.ySize - 1;

/*
  maxLevel is the highest level to show. The depth range stays the one of the whole map.
*/
export const buildMapInstances = (map, emptyTiles, maxLevel = Infinity) => {
  const { offsets, rects } = collectVisibleTiles(map, emptyTiles, maxLevel);

  return {
    count: offsets.length / OFFSET_ITEM_SIZE,
    offsets: new Float32Array(offsets),
    rects: new Float32Array(rects),
    maxDepth: computeMaxDepth(map),
  };
};

/*
  One quad for each tile { x, y, z, tileNumber } of a list, in the order of the list. The highlight of the editor
  uses it.
*/
export const buildTileInstances = (map, tiles) => {
  const offsets = tiles.flatMap((tile) => projectTile(map, tile.x, tile.y, tile.z));
  const rects = tiles.flatMap((tile) => tileAtlasRect(tile.tileNumber));

  return {
    count: tiles.length,
    offsets: new Float32Array(offsets),
    rects: new Float32Array(rects),
    maxDepth: computeMaxDepth(map),
  };
};

export const computeInstanceBounds = ({ count, offsets }) => {
  if (count === 0) {
    return EMPTY_BOUNDS;
  }

  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };

  for (let index = 0; index < count; index++) {
    const left = offsets[index * OFFSET_ITEM_SIZE];
    const top = offsets[index * OFFSET_ITEM_SIZE + 1];

    bounds.minX = Math.min(bounds.minX, left);
    bounds.maxX = Math.max(bounds.maxX, left + TILE_WIDTH);
    bounds.minY = Math.min(bounds.minY, top - TILE_HEIGHT);
    bounds.maxY = Math.max(bounds.maxY, top);
  }

  return bounds;
};
