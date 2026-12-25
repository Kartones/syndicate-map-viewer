/*
  Where a pedestrian can stand, from the tile types of COL01.DAT. The rule comes from the libsyndicate documentation
  and is not verified in the game: a tile is a floor when it has a type with a name that is not None or
  HandrailLight, and the tile above it is None, HandrailLight or the type 16 that has no name.
*/
const TYPE_NONE = 0;
const TYPE_HANDRAIL_LIGHT = 12;
const NAMED_TYPES = 16;
const OPEN_TYPES = Object.freeze([TYPE_NONE, TYPE_HANDRAIL_LIGHT, NAMED_TYPES]);

const isFloor = (type) => type !== TYPE_NONE && type !== TYPE_HANDRAIL_LIGHT && type < NAMED_TYPES;

/*
  The levels of a column where a pedestrian can stand on the tile. column is the stack of tile numbers from the
  lowest level, and tileTypes is the parsed COL01.DAT.
*/
export const walkableLevels = (column, tileTypes) => {
  const types = column.map((tileNumber) => tileTypes[tileNumber]);
  const isOpenAbove = (level) => level === types.length - 1 || OPEN_TYPES.includes(types[level + 1]);

  return types.keys().filter((level) => isFloor(types[level]) && isOpenAbove(level)).toArray();
};
