import { FLOOR_ROAD, floorKindOfTile } from "../entities/floor.js";

const NO_TILE = 0;

const listColumnFloors = (world, column, columnIndex, maxLevel) => {
  const [x, z] = [columnIndex % world.map.xSize, Math.floor(columnIndex / world.map.xSize)];

  return column
    .map((tileNumber, y) => ({ x, y, z, tileNumber }))
    .filter(({ y, tileNumber }) => y <= maxLevel && tileNumber !== NO_TILE)
    .map((tile) => ({ tile, kind: floorKindOfTile(world, tile) }))
    .filter(({ kind }) => kind !== null);
};

/*
  The tiles where a pedestrian can stand by the floor function of the game, at or below maxLevel, as
  { floors, roads }. world is the world of createFloorWorld (parsers/game-floor.js), each one a list of { x, y, z, tileNumber }. roads holds the road tiles, which only agents and
  vehicles use. The function reads the whole column, so a tile under a tile that the level slice hides is still
  not a floor.
*/
export const listFloorTiles = (world, maxLevel) => {
  const found = world.map.tilesData.flatMap((column, columnIndex) => listColumnFloors(world, column, columnIndex, maxLevel));
  const tilesOf = (isRoad) => found.filter(({ kind }) => (kind === FLOOR_ROAD) === isRoad).map(({ tile }) => tile);

  return { floors: tilesOf(false), roads: tilesOf(true) };
};
