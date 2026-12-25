import { findHiddenReason } from "../parsers/game-drawing.js";
import { ENTITY_UNITS_PER_LEVEL } from "./constants.js";

const LOWEST_LEVEL = 0;

const highestLevel = (map) => map.ySize - 1;

// Some entities of the game files are above the levels of the map. They belong to the highest level of the slice.
const entityLevel = (entity, map) => Math.min(Math.floor(entity.tileK / ENTITY_UNITS_PER_LEVEL), highestLevel(map));

/*
  True when the level slice shows a position { tileK } in entity units
*/
export const isPositionShown = (position, maxLevel, map) => entityLevel(position, map) <= maxLevel;

/*
  display is { maxLevel, hiddenKinds }: the highest shown level and a Set of entity kinds that are not shown
*/
export const filterEntities = (entities, { maxLevel, hiddenKinds }, map) =>
  entities.filter((entity) => !hiddenKinds.has(entity.kind) && isPositionShown(entity, maxLevel, map));

/*
  The entities that the game draws and the ones that it does not draw (parsers/game-drawing.js): { drawn, hidden }.
  map is the map as it is now, because a tile 4 hides the entities that are in it.
*/
export const splitByGameDrawing = (entities, map) => {
  const { true: hidden = [], false: drawn = [] } = Object.groupBy(entities, (entity) => findHiddenReason(map, entity) !== null);

  return { drawn, hidden };
};

export const stepMaxLevel = (maxLevel, delta, map) =>
  Math.min(Math.max(maxLevel + delta, LOWEST_LEVEL), highestLevel(map));

export const formatLevelSlice = (maxLevel, map) =>
  `Levels ${LOWEST_LEVEL}..${maxLevel}${maxLevel === highestLevel(map) ? " (all)" : ""}`;
