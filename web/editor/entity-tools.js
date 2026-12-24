import { checkDelete, checkMove, deleteEntity, moveEntity } from "../../parsers/game-edit.js";
import { ENTITY_UNITS_PER_TILE, TILE_STEP_X, TILE_STEP_Y } from "../constants.js";

const UNITS_PER_PIXEL_X = ENTITY_UNITS_PER_TILE / TILE_STEP_X;
const UNITS_PER_PIXEL_Y = ENTITY_UNITS_PER_TILE / TILE_STEP_Y;
const CAN_EDIT = "can move and be deleted";

/*
  Inverse of the projection of web/entity-instances.js for a move at a constant altitude:
  screen x = (tileI - tileJ) / 8 and screen y = (tileI + tileJ) / 16, with y down.
  worldDelta is in source pixels with y up. Returns the offsets of tileI and tileJ in whole units.
*/
export const dragOffset = (worldDelta) => {
  const alongX = worldDelta.x * UNITS_PER_PIXEL_X;
  const alongY = -worldDelta.y * UNITS_PER_PIXEL_Y;

  // + 0 turns the -0 of Math.round into 0
  return { tileI: Math.round((alongY + alongX) / 2) + 0, tileJ: Math.round((alongY - alongX) / 2) + 0 };
};

export const offsetPosition = (entity, { tileI = 0, tileJ = 0, tileK = 0 }) => ({
  tileI: entity.tileI + tileI,
  tileJ: entity.tileJ + tileJ,
  tileK: entity.tileK + tileK,
});

// A reference names a slot of the level file: { kind, index }. A parsed entity is a reference too.
export const isSameRef = (a, b) => a !== null && b !== null && a.kind === b.kind && a.index === b.index;

export const findEntity = (entities, ref) => entities.find((entity) => isSameRef(entity, ref)) ?? null;

export const formatLock = (moveReason, deleteReason) => {
  if (moveReason === null && deleteReason === null) {
    return CAN_EDIT;
  }

  if (moveReason === deleteReason) {
    return `locked: ${moveReason}`;
  }

  const parts = [
    moveReason === null ? null : `move locked: ${moveReason}`,
    deleteReason === null ? null : `delete locked: ${deleteReason}`,
  ];

  return parts.filter((part) => part !== null).join("; ");
};

/*
  What the editor can do with an entity of the level, as a text for the status bar
*/
export const describeLock = (level, mapSize, entity) =>
  formatLock(checkMove(level, entity, offsetPosition(entity, {}), mapSize), checkDelete(level, entity));

/*
  An edit of the level that the rules of parsers/game-edit.js can refuse: { level, reason }.
  With a reason the level is the one that came in.
*/
export const planMove = (level, mapSize, ref, position) => {
  const reason = checkMove(level, ref, position, mapSize);

  return { level: reason === null ? moveEntity(level, ref, position) : level, reason };
};

export const planDelete = (level, ref) => {
  const reason = checkDelete(level, ref);

  return { level: reason === null ? deleteEntity(level, ref) : level, reason };
};
