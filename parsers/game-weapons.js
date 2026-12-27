import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import {
  REASON_UNUSED,
  checkEntity,
  checkFreeSlot,
  checkTargetTile,
  linkAsFirst,
  readPosition,
  unlink,
  writePosition,
} from "./game-edit.js";
import {
  FIRST_WEAPON_LINK,
  HEALTH_OFFSET,
  KIND_PEDESTRIAN,
  KIND_WEAPON,
  NEXT_WEAPON_LINK,
  NO_LINK,
  ORIENTATION_OFFSET,
  OWNER_LINK,
  PEDESTRIAN_CURRENT_WEAPON_OFFSET,
  PEDESTRIAN_FIRST_WEAPON_OFFSET,
  PREVIOUS_WEAPON_LINK,
  SUBTYPE_OFFSET,
  WEAPON_NEXT_OFFSET,
  WEAPON_OWNER_OFFSET,
  WEAPON_PREVIOUS_OFFSET,
  arrayOfKind,
} from "./game-layout.js";
import {
  LINK_FIELD_OFFSETS,
  REASON_BROKEN_INVENTORY,
  checkSlotRef,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  entitySize,
  findFreeSlot,
  findReferences,
  isUsed,
  readEntityLinks,
  readInventory,
  readLink,
  readUint16,
  writeLink,
  writeUint16,
} from "./game-links.js";
import { describeWeaponType, weaponName } from "./game-weapon-types.js";

export { describeWeaponType, weaponName };

/*
  The weapons that a pedestrian carries (see readInventory in game-links.js), and the two edits of that list.
  What the 60 level files show for their 2110 carried weapons:
  - the owner is a pedestrian, and the list of the owner holds the weapon
  - the weapon has the orientation of its owner, and 5 in byte 10 of its slot (a weapon on the ground has 4)
  - 2107 have the position of their owner and are before it in the list of that tile
  - no pedestrian carries more than 6 weapons
  The code of the game has the limit of 8 weapons in two places (see doc/level-file-research.md).
*/
export const MAX_CARRIED_WEAPONS = 8;
export const MOST_WEAPONS_IN_FILES = 6;

const REASON_NO_OWNER = "it has no owner";
const REASON_NOT_A_PEDESTRIAN = "only a pedestrian carries weapons";
const REASON_FULL = `it carries ${MAX_CARRIED_WEAPONS} weapons, the limit of the game code`;
const INVENTORY_LINKS = Object.freeze([NEXT_WEAPON_LINK, PREVIOUS_WEAPON_LINK, OWNER_LINK]);

const readSubtype = (bytes, offset) => bytes[offset + SUBTYPE_OFFSET];

const describeWeapon = (bytes, offset) => {
  const subtype = readSubtype(bytes, offset);
  const type = describeWeaponType(subtype);

  return {
    index: entityRefAt(offset).index,
    subtype,
    name: weaponName(subtype),
    ammunition: readUint16(bytes, offset + HEALTH_OFFSET),
    range: type?.range ?? null,
    fullAmmunition: type?.fullAmmunition ?? null,
  };
};

/*
  The weapons of the pedestrian ref, in the order of its list: [{ index, subtype, name, ammunition, range,
  fullAmmunition }]. range and fullAmmunition come from the table of the game program, or are null.
*/
export const listCarriedWeapons = (bytes, ref) =>
  readInventory(bytes, entityOffset(ref)).weapons.map((offset) => describeWeapon(bytes, offset));

const readOwner = (bytes, offset) => readLink(bytes, offset + WEAPON_OWNER_OFFSET);

const listCarriedOffsets = (bytes) => {
  const { offset, count, entrySize } = arrayOfKind(KIND_WEAPON);

  return Array.from({ length: count }, (_, index) => offset + index * entrySize).filter(
    (slot) => isUsed(bytes, slot) && readOwner(bytes, slot) !== NO_LINK
  );
};

const findSource = (bytes, subtype) => listCarriedOffsets(bytes).find((offset) => readSubtype(bytes, offset) === subtype) ?? null;

/*
  The weapons that giveWeapon can copy: for each subtype that a pedestrian of the level carries, the carried weapon
  in the lowest slot, as { subtype, name, index }, in the order of the subtypes
*/
export const listWeaponSources = (bytes) => {
  assertGameBytes(bytes);

  const subtypes = [...new Set(listCarriedOffsets(bytes).map((offset) => readSubtype(bytes, offset)))].sort((a, b) => a - b);

  return subtypes.map((subtype) => ({ subtype, name: weaponName(subtype), index: entityRefAt(findSource(bytes, subtype)).index }));
};

const checkOwnerList = (bytes, ownerOffset) => {
  const { weapons, isSound } = readInventory(bytes, ownerOffset);

  if (!isSound) {
    return REASON_BROKEN_INVENTORY;
  }

  return weapons.length >= MAX_CARRIED_WEAPONS ? REASON_FULL : null;
};

const checkSource = (bytes, subtype) =>
  findSource(bytes, subtype) === null ? `the level has no carried weapon of subtype ${subtype} to copy` : null;

/*
  Returns the reason why the pedestrian ref cannot get a weapon of the subtype, or null when it can.
  The new weapon is a copy of a carried weapon of the level, because the meaning of some bytes of a weapon is not known.
*/
export const checkGiveWeapon = (bytes, ref, subtype) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  if (ref.kind !== KIND_PEDESTRIAN) {
    return REASON_NOT_A_PEDESTRIAN;
  }

  const offset = entityOffset(ref);

  if (!isUsed(bytes, offset)) {
    return REASON_UNUSED;
  }

  return (
    checkOwnerList(bytes, offset) ??
    checkSource(bytes, subtype) ??
    checkFreeSlot(bytes, KIND_WEAPON) ??
    checkTargetTile(bytes, readPosition(bytes, offset))
  );
};

// The new weapon goes after the last weapon of the list, or the owner names it as its first weapon
const appendToInventory = (bytes, ownerOffset, weapon) => {
  const last = readInventory(bytes, ownerOffset).weapons.at(-1) ?? null;

  writeLink(bytes, last === null ? ownerOffset + PEDESTRIAN_FIRST_WEAPON_OFFSET : last + WEAPON_NEXT_OFFSET, weapon);
  writeLink(bytes, weapon + WEAPON_NEXT_OFFSET, NO_LINK);
  writeLink(bytes, weapon + WEAPON_PREVIOUS_OFFSET, last ?? ownerOffset);
  writeLink(bytes, weapon + WEAPON_OWNER_OFFSET, ownerOffset);
};

/*
  Returns { bytes, ref }: new level bytes where the pedestrian carries one more weapon of the subtype, and the slot
  of that weapon. The weapon is a copy of each byte of the carried weapon of that subtype in the lowest slot, so it
  has the ammunition of that weapon. Only these fields change: the position and the orientation, which become the
  ones of the owner, the links of the two lists, and the link at offset 22, which becomes 0.
  The weapon goes to the lowest free slot, to the end of the list of the owner and to the start of the list of the tile.
  The edit must pass checkGiveWeapon.
*/
export const giveWeapon = (bytes, ref, subtype) => {
  const reason = checkGiveWeapon(bytes, ref, subtype);

  assert(reason === null, `Cannot give a weapon to ${ref?.kind} ${ref?.index}: ${reason}`);

  const given = bytes.slice();
  const ownerOffset = entityOffset(ref);
  const source = findSource(bytes, subtype);
  const weaponRef = findFreeSlot(bytes, KIND_WEAPON);
  const weapon = entityOffset(weaponRef);

  given.copyWithin(weapon, source, source + entitySize(KIND_WEAPON));
  LINK_FIELD_OFFSETS[KIND_WEAPON].forEach((field) => writeUint16(given, weapon + field, NO_LINK));
  writePosition(given, weapon, readPosition(bytes, ownerOffset));
  writeUint16(given, weapon + ORIENTATION_OFFSET, readUint16(bytes, ownerOffset + ORIENTATION_OFFSET));
  appendToInventory(given, ownerOffset, weapon);
  linkAsFirst(given, weapon);

  return { bytes: given, ref: weaponRef };
};

// What names a carried weapon in a sound list: its owner or the weapon before it, and the weapon after it
const listInventoryReferences = (bytes, offset) => {
  const previous = readLink(bytes, offset + WEAPON_PREVIOUS_OFFSET);
  const next = readLink(bytes, offset + WEAPON_NEXT_OFFSET);
  const before = previous === readOwner(bytes, offset) ? FIRST_WEAPON_LINK : NEXT_WEAPON_LINK;

  return [
    `${describeEntityAt(previous)} (${before})`,
    ...(next === NO_LINK ? [] : [`${describeEntityAt(next)} (${PREVIOUS_WEAPON_LINK})`]),
  ];
};

const checkOtherLinks = (bytes, ref) => {
  const offset = entityOffset(ref);
  const expected = listInventoryReferences(bytes, offset);
  const reference = findReferences(bytes, offset).find((text) => !expected.includes(text));

  if (reference !== undefined) {
    return `${reference} points to it`;
  }

  const link = readEntityLinks(bytes, ref).find(({ name }) => !INVENTORY_LINKS.includes(name));

  return link === undefined ? null : `it points to ${describeEntityAt(link.target)} (${link.name})`;
};

/*
  The 36 pedestrians of the game files that name a current weapon have an animation that shows a weapon.
  The editor does not know how to change that animation, so it does not take that weapon away.
*/
const checkOwner = (bytes, offset, ownerOffset) => {
  const { weapons, isSound } = readInventory(bytes, ownerOffset);
  const owner = describeEntityAt(ownerOffset);

  if (!isSound || !weapons.includes(offset)) {
    return `the list of the weapons of ${owner} has broken links`;
  }

  const isCurrent = readLink(bytes, ownerOffset + PEDESTRIAN_CURRENT_WEAPON_OFFSET) === offset;

  return isCurrent ? `it is the current weapon of ${owner}` : null;
};

/*
  Returns the reason why the carried weapon ref cannot be removed from the level, or null when it can
*/
export const checkRemoveWeapon = (bytes, ref) => {
  const reason = checkSlotRef(ref);

  if (reason !== null) {
    return reason;
  }

  const offset = entityOffset(ref);

  if (!isUsed(bytes, offset)) {
    return REASON_UNUSED;
  }

  const ownerOffset = readOwner(bytes, offset);

  if (ownerOffset === NO_LINK) {
    return REASON_NO_OWNER;
  }

  return checkOwner(bytes, offset, ownerOffset) ?? checkOtherLinks(bytes, ref) ?? checkEntity(bytes, ref);
};

const removeFromInventory = (bytes, offset) => {
  const ownerOffset = readOwner(bytes, offset);
  const previous = readLink(bytes, offset + WEAPON_PREVIOUS_OFFSET);
  const next = readLink(bytes, offset + WEAPON_NEXT_OFFSET);

  writeLink(bytes, previous === ownerOffset ? ownerOffset + PEDESTRIAN_FIRST_WEAPON_OFFSET : previous + WEAPON_NEXT_OFFSET, next);

  if (next !== NO_LINK) {
    writeLink(bytes, next + WEAPON_PREVIOUS_OFFSET, previous);
  }
};

/*
  Returns new level bytes without the carried weapon: it leaves the list of its owner and the list of its tile,
  and its whole slot becomes 0. The edit must pass checkRemoveWeapon.
*/
export const removeWeapon = (bytes, ref) => {
  const reason = checkRemoveWeapon(bytes, ref);

  assert(reason === null, `Cannot remove ${ref?.kind} ${ref?.index}: ${reason}`);

  const removed = bytes.slice();
  const offset = entityOffset(ref);

  removeFromInventory(removed, offset);
  unlink(removed, offset);
  removed.fill(0, offset, offset + entitySize(KIND_WEAPON));

  return removed;
};
