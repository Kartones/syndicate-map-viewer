import { checkClone, checkDelete, checkMove, cloneEntity, deleteEntity, findCloneSlot, moveEntity } from "../../parsers/game-edit.js";
import { checkEntityField, setEntityField } from "../../parsers/game-fields.js";
import { KIND_PEDESTRIAN, KIND_WEAPON, LAST_PLAYER_SLOT, PEDESTRIAN_GROUP_AGENT, PEDESTRIAN_SLOTS_PER_PLAYER } from "../../parsers/game-layout.js";
import { countSlots } from "../../parsers/game-links.js";
import { checkRetarget, setObjectiveTarget } from "../../parsers/game-objectives.js";
import { checkWalkPoint, setWalkPoint } from "../../parsers/game-scripts.js";
import { checkGiveWeapon, checkRemoveWeapon, giveWeapon, listCarriedWeapons, removeWeapon } from "../../parsers/game-weapons.js";
import { ENTITY_UNITS_PER_TILE } from "../constants.js";
import { cloneSlotNote } from "../hints.js";

const CAN_EDIT = "can move and be deleted";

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
const plan = (level, reason, edit) => ({ level: reason === null ? edit() : level, reason });

export const planMove = (level, mapSize, ref, position) =>
  plan(level, checkMove(level, ref, position, mapSize), () => moveEntity(level, ref, position));

export const planDelete = (level, ref) => plan(level, checkDelete(level, ref), () => deleteEntity(level, ref));

// animation is the animation tables of the scene, for the picture of an entity that turns, or null
export const planField = (level, ref, field, value, animation) =>
  plan(level, checkEntityField(level, ref, field, value, animation), () => setEntityField(level, ref, field, value, animation));

export const planGiveWeapon = (level, ref, subtype) =>
  plan(level, checkGiveWeapon(level, ref, subtype), () => giveWeapon(level, ref, subtype).bytes);

const checkCarriedBy = (level, ref, weaponIndex) => {
  const isCarried = listCarriedWeapons(level, ref).some((weapon) => weapon.index === weaponIndex);

  return isCarried ? checkRemoveWeapon(level, { kind: KIND_WEAPON, index: weaponIndex }) : `it does not carry weapon ${weaponIndex}`;
};

export const planRemoveWeapon = (level, ref, weaponIndex) =>
  plan(level, checkCarriedBy(level, ref, weaponIndex), () => removeWeapon(level, { kind: KIND_WEAPON, index: weaponIndex }));

export const planRetarget = (level, objectiveIndex, ref) =>
  plan(level, checkRetarget(level, objectiveIndex, ref), () => setObjectiveTarget(level, objectiveIndex, ref));

// halfTile is { x, z }: the position of a walk step of a script, in half tiles
export const planWalkPoint = (level, mapSize, stepIndex, halfTile) =>
  plan(level, checkWalkPoint(level, stepIndex, halfTile, mapSize), () => setWalkPoint(level, stepIndex, halfTile));

// Where a copy can go, from its source: one tile along tileI, along tileJ, back along tileI, back along tileJ
const CLONE_OFFSETS = Object.freeze([
  { tileI: ENTITY_UNITS_PER_TILE },
  { tileJ: ENTITY_UNITS_PER_TILE },
  { tileI: -ENTITY_UNITS_PER_TILE },
  { tileJ: -ENTITY_UNITS_PER_TILE },
]);

const listCloneAttempts = (level, mapSize, entity) =>
  CLONE_OFFSETS.map((offset) => {
    const position = offsetPosition(entity, offset);

    return { position, reason: checkClone(level, entity, position, mapSize) };
  });

/*
  Returns the reason why no tile next to the entity accepts a copy of it, or null when one does.
  The reason is the one of the first tile.
*/
export const checkCloneNear = (level, mapSize, entity) => {
  const attempts = listCloneAttempts(level, mapSize, entity);

  return attempts.some(({ reason }) => reason === null) ? null : attempts[0].reason;
};

/*
  A copy of the entity on the first tile next to it that accepts one: { level, ref, reason }, where ref is the slot
  of the copy. With a reason the level is the one that came in and ref is null.
*/
export const planClone = (level, mapSize, entity) => {
  const attempts = listCloneAttempts(level, mapSize, entity);
  const accepted = attempts.find(({ reason }) => reason === null);

  if (accepted === undefined) {
    return { level, ref: null, reason: attempts[0].reason };
  }

  const { bytes, ref } = cloneEntity(level, entity, accepted.position, mapSize);

  return { level: bytes, ref, reason: null };
};

/*
  A clone has a note in two cases. Its slot is in the block of the human player, where the game keeps only the
  squad: this is possible only for a source of that block. Or it is an agent in a slot after the slots of the players.
*/
const needsSlotNote = (isAgent, slot) => slot < PEDESTRIAN_SLOTS_PER_PLAYER || (isAgent && slot > LAST_PLAYER_SLOT);

/*
  A note about the slot that a clone of the entity gets, or null (see findCloneSlot in parsers/game-edit.js). The
  editor does not refuse the clone. entity is a parsed entity: a pedestrian has a group.
*/
export const describeCloneSlot = (level, entity) => {
  const slot = entity.kind === KIND_PEDESTRIAN ? findCloneSlot(level, entity) : null;
  const hasNote = slot !== null && needsSlotNote(entity.group === PEDESTRIAN_GROUP_AGENT, slot.index);

  return hasNote ? cloneSlotNote(slot.index) : null;
};

export const formatSlotUsage = (level, kind) => {
  const { used, total } = countSlots(level, kind);

  return `${kind}s ${used}/${total}`;
};
