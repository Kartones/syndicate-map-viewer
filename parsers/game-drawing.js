import { FLAG_NOT_DRAWN, UNITS_PER_LEVEL, UNITS_PER_TILE_SHIFT } from "./game-layout.js";

/*
  What the game does not draw (see "The flags of an entity" and "The five transparent tiles" in
  doc/level-file-research.md): an entity with bit 1 of its flags, such as a driver, a passenger or a hidden window,
  and an entity that is in a tile 4, the tile for the inside of a building.
*/
export const HIDING_TILE = 4;
export const REASON_HIDING_TILE = `the game does not draw it: it is in a tile ${HIDING_TILE}`;
export const REASON_HIDDEN_FLAG = `the game does not draw it: bit ${FLAG_NOT_DRAWN} of its flags (byte 10) is set`;

const tileNumberAt = ({ xSize, ySize, zSize, tilesData }, column, row, level) =>
  column < xSize && row < zSize && level < ySize ? tilesData[column + row * xSize][level] : null;

/*
  True when the tile that holds the position { tileI, tileJ, tileK } is the tile 4
*/
export const isInHidingTile = (map, { tileI, tileJ, tileK }) =>
  tileNumberAt(map, tileI >> UNITS_PER_TILE_SHIFT, tileJ >> UNITS_PER_TILE_SHIFT, Math.floor(tileK / UNITS_PER_LEVEL)) === HIDING_TILE;

/*
  Returns the reason why the game does not draw the entity { tileI, tileJ, tileK, flags }, or null when it draws it
*/
export const findHiddenReason = (map, entity) => {
  if ((entity.flags & FLAG_NOT_DRAWN) !== 0) {
    return REASON_HIDDEN_FLAG;
  }

  return isInHidingTile(map, entity) ? REASON_HIDING_TILE : null;
};
