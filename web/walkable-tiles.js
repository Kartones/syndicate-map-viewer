import { walkableLevels } from "../entities/walkable.js";

/*
  The tiles where a pedestrian can stand (entities/walkable.js), at or below maxLevel: [{ x, y, z, tileNumber }].
  The rule reads the whole column, so a tile under a tile that the level slice hides is still not a floor.
*/
export const listWalkableTiles = (map, tileTypes, maxLevel) =>
  map.tilesData.flatMap((column, columnIndex) =>
    walkableLevels(column, tileTypes)
      .filter((y) => y <= maxLevel)
      .map((y) => ({ x: columnIndex % map.xSize, y, z: Math.floor(columnIndex / map.xSize), tileNumber: column[y] }))
  );
