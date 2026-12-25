/*
  The table of the game program for each weapon subtype (see "The weapon slot" in doc/level-file-research.md): the
  name, the range in entity units, the full ammunition and the animation of the weapon on the ground. The game
  sets that animation in each turn, so a weapon has no direction.
*/
const weaponType = (name, range, fullAmmunition, groundAnimation) => Object.freeze({ name, range, fullAmmunition, groundAnimation });

const WEAPON_TYPES = Object.freeze({
  1: weaponType("persuadertron", 256, 50, 367),
  2: weaponType("pistol", 1280, 12, 368),
  3: weaponType("gauss gun", 5120, 2, 369),
  4: weaponType("shotgun", 1024, 11, 370),
  5: weaponType("uzi", 1792, 49, 371),
  6: weaponType("mini-gun", 2816, 499, 372),
  7: weaponType("laser", 4096, 4, 373),
  8: weaponType("flamer", 512, 999, 374),
  9: weaponType("long range", 6144, 29, 375),
  10: weaponType("scanner", 4096, 19, 376),
  11: weaponType("medikit", 256, 0, 377),
  12: weaponType("time bomb", 1000, 199, 378),
  13: weaponType("access card", 256, 0, 379),
  16: weaponType("auto mapper", 256, 0, 380),
  17: weaponType("energy shield", 768, 199, 381),
});

/*
  The entry of the table for a subtype: { name, range, fullAmmunition, groundAnimation }, or null
*/
export const describeWeaponType = (subtype) => WEAPON_TYPES[subtype] ?? null;

export const weaponName = (subtype) => WEAPON_TYPES[subtype]?.name ?? `subtype ${subtype}`;

export const WEAPON_SUBTYPE_NAMES = Object.freeze(Object.fromEntries(Object.entries(WEAPON_TYPES).map(([subtype, { name }]) => [subtype, name])));
