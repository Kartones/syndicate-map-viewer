import { composeFrame } from "../entities/sprite-frame.js";
import { parseGame } from "../parsers/game-parser.js";

const NO_OWNER = 0;

const isOnTheMap = (weapon) => weapon.ownerOffset === NO_OWNER;

/*
  Entities with a position of their own. A weapon with an owner is in the inventory of a pedestrian.
*/
export const listPlacedEntities = (game) => [
  ...game.pedestrians,
  ...game.vehicles,
  ...game.objects,
  ...game.weapons.filter(isOnTheMap),
];

const entitiesByLevel = new WeakMap();

/*
  The placed entities of the bytes of a level file. The editor treats level bytes as immutable, so the list of a
  byte array is parsed one time.
*/
export const listLevelEntities = (levelBytes) => {
  if (!entitiesByLevel.has(levelBytes)) {
    entitiesByLevel.set(levelBytes, listPlacedEntities(parseGame(levelBytes)));
  }

  return entitiesByLevel.get(levelBytes);
};

/*
  Returns a Map of frame index -> composed frame, for the frames of the entities that have an image
*/
export const composeEntityFrames = (entities, spriteData) => {
  const frameIndexes = new Set(entities.map((entity) => entity.currentFrame));

  return new Map(
    frameIndexes
      .values()
      .map((frameIndex) => [frameIndex, composeFrame(frameIndex, spriteData)])
      .filter(([, frame]) => frame.width > 0 && frame.height > 0)
  );
};
