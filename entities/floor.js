/*
  The floor function of the game, from its code (see "The floor and the roads" in doc/level-file-research.md).
  It gives the height of the floor in a tile from the type of the tile in COL01.DAT, and the game uses it to keep a
  pedestrian on the floor and to decide a step.
  world is { map, tileTypes, hasTrainAt }: the map, the parsed COL01.DAT and a function (column, row) that tells if
  a train is on a tile. A position is in entity units: 256 for one tile and 128 for one level.
  The game wraps a row above the map. This code reads such a row as no tile.
*/
const UNITS_PER_TILE_SHIFT = 8;
const UNITS_PER_LEVEL_SHIFT = 7;
const UNITS_PER_LEVEL = 128;
const SUB_TILE_MASK = 0xff;
const LEVEL_MASK = ~(UNITS_PER_LEVEL - 1);
const NO_FLOOR = 0;
const NO_TILE = 0;

const TYPE_BLOCKED = 12;
const TYPE_TRAIN_FLOOR = 16;
const ROAD_TYPES = Object.freeze([6, 7, 8, 9, 11, 15]);

// What the code adds to the bottom of the level: a height that no step reaches
const BLOCKED_HEIGHT = 0x1000;
const BLOCKED_ROAD_HEIGHT = 0x100;
const MAX_STEP = 32;

export const FLOOR_PLAIN = "floor";
export const FLOOR_ROAD = "road";

const half = (subTile) => (subTile & SUB_TILE_MASK) >> 1;

// The height of each slope type above the bottom of its level, from the place inside the tile
const SLOPE_HEIGHTS = Object.freeze({
  1: (tileI, tileJ) => half(~tileJ),
  2: (tileI, tileJ) => half(tileJ),
  3: (tileI) => half(tileI),
  4: (tileI) => half(~tileI),
});

export const isRoadType = (type) => ROAD_TYPES.includes(type);

const tileNumberAt = ({ xSize, ySize, zSize, tilesData }, column, row, level) => {
  const isInside = column < xSize && row >= 0 && row < zSize && level >= 0 && level < ySize;

  return isInside ? tilesData[column + row * xSize][level] : NO_TILE;
};

const columnOf = (tileI) => (tileI >> UNITS_PER_TILE_SHIFT) & SUB_TILE_MASK;

const rowOf = (tileJ) => tileJ >> UNITS_PER_TILE_SHIFT;

const flatHeight = (type, hasTrain, blocksRoads) => {
  if (type === TYPE_TRAIN_FLOOR) {
    return hasTrain() ? UNITS_PER_LEVEL : null;
  }

  if (type === TYPE_BLOCKED) {
    return BLOCKED_HEIGHT;
  }

  return blocksRoads && isRoadType(type) ? BLOCKED_ROAD_HEIGHT : UNITS_PER_LEVEL;
};

/*
  The height of the floor in the tile that holds the point (tileI, tileJ) at the altitude, or 0 for no floor.
  The tile number 0 and a tile of type 0 have no floor. A slope has a height from the place inside the tile.
  Type 12 gives a height far above the tile. Type 16 has a floor only with a train on the tile.
  With blocksRoads, a road tile gives a height that no step reaches: the game uses this for a pedestrian that is
  not an agent and does not stand on a road.
*/
export const tileFloorHeight = (world, tileI, tileJ, altitude, { blocksRoads = false } = {}) => {
  const [column, row] = [columnOf(tileI), rowOf(tileJ)];
  const tileNumber = tileNumberAt(world.map, column, row, altitude >> UNITS_PER_LEVEL_SHIFT);
  const type = world.tileTypes[tileNumber];

  if (tileNumber === NO_TILE || type === 0) {
    return NO_FLOOR;
  }

  const base = altitude & LEVEL_MASK;
  const height = type in SLOPE_HEIGHTS ? SLOPE_HEIGHTS[type](tileI, tileJ) : flatHeight(type, () => world.hasTrainAt(column, row), blocksRoads);

  return height === null ? NO_FLOOR : base + height;
};

/*
  The altitude of the floor for a position { tileI, tileJ, tileK }: the game looks in the tile of the level above
  the position, then in the tile below it, then one level lower. With no floor it gives the bottom of that level.
*/
export const findFloor = (world, { tileI, tileJ, tileK }, options) => {
  const heightAt = (altitude) => tileFloorHeight(world, tileI, tileJ, altitude, options);
  const nearest = [tileK + UNITS_PER_LEVEL - 1, tileK - 1].map(heightAt).find((height) => height !== NO_FLOOR);
  const lower = tileK - UNITS_PER_LEVEL - 1;

  if (nearest !== undefined) {
    return nearest;
  }

  if (lower < 0) {
    return (lower + 1) & LEVEL_MASK;
  }

  const lowerFloor = heightAt(lower);

  return lowerFloor === NO_FLOOR ? lower & LEVEL_MASK : lowerFloor;
};

/*
  True when the position is at the altitude of the floor that the game finds for it
*/
export const standsOnFloor = (world, position) => findFloor(world, position) === position.tileK;

const typeAt = (world, tileI, tileJ, altitude) =>
  world.tileTypes[tileNumberAt(world.map, columnOf(tileI), rowOf(tileJ), altitude >> UNITS_PER_LEVEL_SHIFT)];

const standsOnRoad = (world, { tileI, tileJ, tileK }) => isRoadType(typeAt(world, tileI, tileJ, tileK - 1));

/*
  True when the pedestrian { tileI, tileJ, tileK, isAgent } can step to the point target = { tileI, tileJ }: the floor
  there is not more than 32 units above or below its altitude. For a pedestrian that is not an agent a road tile
  is not a floor, unless the pedestrian stands on a road. A crossing (type 14) is a floor for each pedestrian.
  The code of the game has two more cases that this function leaves out: bit 8 of byte 29 of the pedestrian
  permits the roads, and bit 2 of byte 11 permits a step down of any height.
*/
export const canStep = (world, pedestrian, target) => {
  const blocksRoads = !pedestrian.isAgent && !standsOnRoad(world, pedestrian);
  const floor = findFloor(world, { tileI: target.tileI, tileJ: target.tileJ, tileK: pedestrian.tileK }, { blocksRoads });

  return Math.abs(floor - pedestrian.tileK) <= MAX_STEP;
};

const UNITS_PER_TILE = 1 << UNITS_PER_TILE_SHIFT;
const HALF_TILE = UNITS_PER_TILE / 2;

/*
  What the tile { x, y, z } of the map is for a pedestrian at its centre: FLOOR_ROAD for a road that only agents
  and vehicles use (the types 6, 7, 8, 9, 11 and 15), FLOOR_PLAIN for a floor of a different type, or null when a
  pedestrian cannot stand there by the floor function
*/
export const floorKindOfTile = (world, { x, y, z }) => {
  const [tileI, tileJ] = [x * UNITS_PER_TILE + HALF_TILE, z * UNITS_PER_TILE + HALF_TILE];
  const type = world.tileTypes[tileNumberAt(world.map, x, z, y)];
  const height = tileFloorHeight(world, tileI, tileJ, y * UNITS_PER_LEVEL);

  if (height === NO_FLOOR || !standsOnFloor(world, { tileI, tileJ, tileK: height })) {
    return null;
  }

  return isRoadType(type) ? FLOOR_ROAD : FLOOR_PLAIN;
};
