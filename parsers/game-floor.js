import { KIND_VEHICLE, UNITS_PER_TILE_SHIFT } from "./game-layout.js";
import { isTrainSubtype } from "./game-vehicles.js";

const tileKey = (column, row) => `${column},${row}`;

const isTrain = ({ kind, subtype }) => kind === KIND_VEHICLE && isTrainSubtype(subtype);

/*
  What the floor function of the game needs (entities/floor.js): { map, tileTypes, hasTrainAt }, the map, the
  parsed COL01.DAT and the tiles that hold a train of the level. entities is the parsed entities of the level, or
  an empty list for a map with no level. The game looks for the train in the entity list of the tile, and this
  function uses the position of the train.
*/
export const createFloorWorld = (map, tileTypes, entities) => {
  const trainTiles = new Set(
    entities.filter(isTrain).map(({ tileI, tileJ }) => tileKey(tileI >> UNITS_PER_TILE_SHIFT, tileJ >> UNITS_PER_TILE_SHIFT))
  );

  return { map, tileTypes, hasTrainAt: (column, row) => trainTiles.has(tileKey(column, row)) };
};
