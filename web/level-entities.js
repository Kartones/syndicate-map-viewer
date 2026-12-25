import { composeFrame } from "../entities/sprite-frame.js";
import { listDirectionFrames } from "../parsers/direction.js";
import { parseGame } from "../parsers/game-parser.js";
import { listLoopFrames } from "./animation-frames.js";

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
  The animation tables that parsers/direction.js needs: { anims, frames }, or null when the sprite data has no
  list of animations
*/
export const toAnimation = ({ anims, frames }) => (anims === undefined ? null : { anims, frames });

/*
  Returns a Map of frame index -> composed frame, for the frames of the entities that have an image.
  It also holds the frames that a change of direction can give to an entity, so that the editor can draw them,
  and the frames of the loop of each of these frames, so that the viewer can play the animations.
*/
export const composeEntityFrames = (entities, spriteData) => {
  const animation = toAnimation(spriteData);
  const stillFrames = new Set(entities.flatMap((entity) => [entity.currentFrame, ...listDirectionFrames(entity, animation)]));
  const frameIndexes = new Set(stillFrames.values().flatMap((frameIndex) => listLoopFrames(spriteData.frames, frameIndex).frames));

  return new Map(
    frameIndexes
      .values()
      .map((frameIndex) => [frameIndex, composeFrame(frameIndex, spriteData)])
      .filter(([, frame]) => frame.width > 0 && frame.height > 0)
  );
};
