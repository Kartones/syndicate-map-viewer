import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  armPedestrian,
  buildEmptyLevel,
  listChangedPositions,
  objectAt,
  pedestrianAt,
  placeList,
  readUint16,
  tableEntryAt,
  weaponAt,
  writeUint16,
} from "../test-support/game-level.js";
import { readEntityList, readInventory, validateLevelLinks } from "./game-links.js";
import {
  checkGiveWeapon,
  checkRemoveWeapon,
  giveWeapon,
  listCarriedWeapons,
  listWeaponSources,
  removeWeapon,
  describeWeaponType,
  weaponName,
} from "./game-weapons.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const WEAPON_4 = { kind: "weapon", index: 4 };
const WEAPON_6 = { kind: "weapon", index: 6 };
const WEAPON_9 = { kind: "weapon", index: 9 };

/*
  Tile (3, 2): weapon 6 (71232, link 38458) -> weapon 4 (71160, link 38386) -> pedestrian 0 (32776, link 2) -> object 2.
  Pedestrian 0 carries weapon 4 (subtype 5, ammunition 299) and then weapon 6 (subtype 2, ammunition 12).
  A carried weapon has 5 in byte 10 and the orientation of its owner (64).
  Tile (5, 7): pedestrian 1 (32868, link 94) with no weapon and orientation 192.
  Tile (8, 8): weapon 9 (71340) on the ground, subtype 7.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [weaponAt(6), weaponAt(4), pedestrianAt(0), objectAt(2)], [4, 4, 1, 5]);
  placeList(bytes, 5, 7, [pedestrianAt(1)], [1]);
  placeList(bytes, 8, 8, [weaponAt(9)], [4]);
  armPedestrian(bytes, 32776, [71160, 71232]);
  [[71160, 5, 299], [71232, 2, 12], [71340, 7, 5]].forEach(([offset, subtype, ammunition]) => {
    bytes[offset + 25] = subtype;
    writeUint16(bytes, offset + 20, ammunition);
  });
  [71160, 71232].forEach((offset) => { bytes[offset + 10] = 5; });
  [32776, 71160, 71232].forEach((offset) => writeUint16(bytes, offset + 26, 64));
  writeUint16(bytes, 32868 + 26, 192);

  return bytes;
};

describe("readInventory", () => {
  it("lists the weapons of a pedestrian in the order of the list", () => {
    assert.deepEqual(readInventory(buildLevel(), 32776), { weapons: [71160, 71232], isSound: true });
    assert.deepEqual(readInventory(buildLevel(), 32868), { weapons: [], isSound: true });
  });

  it("stops at a weapon that does not name the owner, or the weapon before it, and says that the list is not sound", () => {
    const wrongOwner = buildLevel();
    const wrongPrevious = buildLevel();
    writeUint16(wrongOwner, 71232 + 32, 94);
    writeUint16(wrongPrevious, 71160 + 30, 38458);

    assert.deepEqual(readInventory(wrongOwner, 32776), { weapons: [71160], isSound: false });
    assert.deepEqual(readInventory(wrongPrevious, 32776), { weapons: [], isSound: false });
  });

  it("stops at a link that names no weapon in use", () => {
    const toPedestrian = buildLevel();
    const toUnused = buildLevel();
    writeUint16(toPedestrian, 71232 + 28, 94);
    toUnused[71232 + 24] = 0;

    assert.deepEqual(readInventory(toPedestrian, 32776), { weapons: [71160, 71232], isSound: false });
    assert.deepEqual(readInventory(toUnused, 32776), { weapons: [71160], isSound: false });
  });
});

describe("weaponName", () => {
  it("names the subtypes of the table of the game program and gives the number of the others", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 17, 14, 15, 0].map(weaponName),
      [
        "persuadertron", "pistol", "gauss gun", "shotgun", "uzi", "mini-gun", "laser", "flamer", "long range", "scanner",
        "medikit", "time bomb", "access card", "auto mapper", "energy shield", "subtype 14", "subtype 15", "subtype 0",
      ]
    );
  });
});

describe("describeWeaponType", () => {
  it("gives the range, the full ammunition and the animation on the ground from the table of the game program", () => {
    assert.deepEqual(describeWeaponType(5), { name: "uzi", range: 1792, fullAmmunition: 49, groundAnimation: 371 });
    assert.deepEqual(describeWeaponType(12), { name: "time bomb", range: 1000, fullAmmunition: 199, groundAnimation: 378 });
    assert.deepEqual(describeWeaponType(16), { name: "auto mapper", range: 256, fullAmmunition: 0, groundAnimation: 380 });
  });

  it("holds the range and the full ammunition of each of the 15 subtypes", () => {
    const table = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 17].map((subtype) => {
      const { range, fullAmmunition } = describeWeaponType(subtype);

      return [range, fullAmmunition];
    });

    assert.deepEqual(table, [
      [256, 50], [1280, 12], [5120, 2], [1024, 11], [1792, 49], [2816, 499], [4096, 4], [512, 999],
      [6144, 29], [4096, 19], [256, 0], [1000, 199], [256, 0], [256, 0], [768, 199],
    ]);
  });

  it("is null for a subtype that the table does not hold", () => {
    assert.deepEqual([0, 14, 15, 18].map(describeWeaponType), [null, null, null, null]);
  });
});

describe("listCarriedWeapons", () => {
  it("gives the slot, the subtype, the name, the ammunition, the range and the full ammunition of each weapon of a pedestrian", () => {
    assert.deepEqual(listCarriedWeapons(buildLevel(), PEDESTRIAN_0), [
      { index: 4, subtype: 5, name: "uzi", ammunition: 299, range: 1792, fullAmmunition: 49 },
      { index: 6, subtype: 2, name: "pistol", ammunition: 12, range: 1280, fullAmmunition: 12 },
    ]);
    assert.deepEqual(listCarriedWeapons(buildLevel(), PEDESTRIAN_1), []);
  });
});

describe("listWeaponSources", () => {
  it("gives the carried weapon in the lowest slot for each subtype, by subtype, and no weapon on the ground", () => {
    const bytes = giveWeapon(buildLevel(), PEDESTRIAN_1, 5).bytes;

    assert.deepEqual(listWeaponSources(bytes), [
      { subtype: 2, name: "pistol", index: 6 },
      { subtype: 5, name: "uzi", index: 0 },
    ]);
  });
});

describe("giveWeapon", () => {
  it("copies a carried weapon of the subtype to the lowest free slot, for a pedestrian with no weapon", () => {
    const bytes = buildLevel();

    const given = giveWeapon(bytes, PEDESTRIAN_1, 5);

    assert.deepEqual(given.ref, { kind: "weapon", index: 0 });
    assert.deepEqual(readInventory(given.bytes, 32868), { weapons: [71016], isSound: true });
    assert.deepEqual(readEntityList(given.bytes, 5, 7), [71016, 32868]);
    assert.deepEqual([4, 6, 8, 20, 26, 28, 30, 32].map((field) => readUint16(given.bytes, 71016 + field)), [1408, 1920, 128, 299, 192, 0, 94, 94]);
    assert.deepEqual([given.bytes[71016 + 10], given.bytes[71016 + 24], given.bytes[71016 + 25]], [5, 4, 5]);
    assert.deepEqual(validateLevelLinks(given.bytes), []);
  });

  it("changes only the new slot, the first weapon link of the pedestrian and the list of its tile", () => {
    const bytes = buildLevel();

    const changed = listChangedPositions(bytes, giveWeapon(bytes, PEDESTRIAN_1, 5).bytes);

    assert.deepEqual(changed.filter((position) => position < 71016 || position >= 71052), [1808, 1809, 32870, 32871, 32926, 32927]);
  });

  it("puts the new weapon after the last weapon of a pedestrian that has weapons, and first in the list of the tile", () => {
    const bytes = buildLevel();

    const given = giveWeapon(bytes, PEDESTRIAN_0, 2);

    assert.deepEqual(readInventory(given.bytes, 32776), { weapons: [71160, 71232, 71016], isSound: true });
    assert.deepEqual(readEntityList(given.bytes, 3, 2), [71016, 71232, 71160, 32776, 59076]);
    assert.deepEqual([20, 26, 28, 30, 32].map((field) => readUint16(given.bytes, 71016 + field)), [12, 64, 0, 38458, 2]);
    assert.equal(readUint16(given.bytes, 32776 + 58), 38386);
    assert.deepEqual(validateLevelLinks(given.bytes), []);
  });

  it("clears the link at offset 22 of the copy", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 71160 + 22, 94);

    assert.equal(readUint16(giveWeapon(bytes, PEDESTRIAN_1, 5).bytes, 71016 + 22), 0);
  });

  it("does not change the bytes it receives, and throws when checkGiveWeapon refuses", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    giveWeapon(bytes, PEDESTRIAN_1, 5);

    assert.deepEqual(bytes, copy);
    assert.throws(() => giveWeapon(bytes, PEDESTRIAN_1, 7), /Cannot give a weapon to pedestrian 1: the level has no carried weapon of subtype 7 to copy/);
  });
});

describe("checkGiveWeapon", () => {
  it("accepts a subtype that a pedestrian of the level carries", () => {
    assert.equal(checkGiveWeapon(buildLevel(), PEDESTRIAN_1, 5), null);
    assert.equal(checkGiveWeapon(buildLevel(), PEDESTRIAN_0, 2), null);
  });

  it("refuses a subtype that only a weapon on the ground has: the copy would have the fields of a weapon on the ground", () => {
    assert.equal(checkGiveWeapon(buildLevel(), PEDESTRIAN_1, 7), "the level has no carried weapon of subtype 7 to copy");
  });

  it("accepts the weapons 3 to 8 and refuses a ninth weapon: the game code permits 8", () => {
    const bytes = buildLevel();
    const withSeven = [5, 5, 5, 2, 2].reduce((level, subtype) => giveWeapon(level, PEDESTRIAN_0, subtype).bytes, bytes);
    const withEight = giveWeapon(withSeven, PEDESTRIAN_0, 2).bytes;

    assert.equal(checkGiveWeapon(withSeven, PEDESTRIAN_0, 2), null);
    assert.equal(readInventory(withEight, 32776).weapons.length, 8);
    assert.equal(checkGiveWeapon(withEight, PEDESTRIAN_0, 2), "it carries 8 weapons, the limit of the game code");
    assert.deepEqual(validateLevelLinks(withEight), []);
  });

  it("refuses a slot that is not a pedestrian in use", () => {
    assert.equal(checkGiveWeapon(buildLevel(), { kind: "pedestrian", index: 9 }, 5), "the slot is not in use");
    assert.equal(checkGiveWeapon(buildLevel(), WEAPON_9, 5), "only a pedestrian carries weapons");
  });

  it("refuses when the list of the weapons of the pedestrian has broken links", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 71232 + 32, 94);

    assert.equal(checkGiveWeapon(bytes, PEDESTRIAN_0, 2), "the list of its weapons has broken links");
  });

  it("refuses when the level has no free weapon slot", () => {
    const bytes = buildLevel();

    for (let slot = 0; slot < 512; slot++) {
      bytes[71016 + slot * 36 + 24] ||= 4;
    }

    assert.equal(checkGiveWeapon(bytes, PEDESTRIAN_1, 5), "no free weapon slot: 512 of 512 in use");
  });

  it("refuses when the list of the tile of the pedestrian does not start correctly", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32868 + 2, 38386);

    assert.equal(checkGiveWeapon(bytes, PEDESTRIAN_1, 5), "the entity list of the target tile has broken links");
  });
});

describe("removeWeapon", () => {
  it("takes the first weapon out: the pedestrian names the next weapon, which names the pedestrian", () => {
    const bytes = buildLevel();

    const removed = removeWeapon(bytes, WEAPON_4);

    assert.deepEqual(readInventory(removed, 32776), { weapons: [71232], isSound: true });
    assert.equal(readUint16(removed, 32776 + 58), 38458);
    assert.equal(readUint16(removed, 71232 + 30), 2);
    assert.deepEqual(readEntityList(removed, 3, 2), [71232, 32776, 59076]);
    assert.ok(removed.subarray(71160, 71196).every((byte) => byte === 0));
    assert.deepEqual(validateLevelLinks(removed), []);
  });

  it("takes the last weapon out: the weapon before it ends the list", () => {
    const bytes = buildLevel();

    const removed = removeWeapon(bytes, WEAPON_6);

    assert.deepEqual(readInventory(removed, 32776), { weapons: [71160], isSound: true });
    assert.equal(readUint16(removed, 71160 + 28), 0);
    assert.deepEqual(readEntityList(removed, 3, 2), [71160, 32776, 59076]);
    assert.ok(removed.subarray(71232, 71268).every((byte) => byte === 0));
    assert.deepEqual(validateLevelLinks(removed), []);
  });

  it("takes a middle weapon out: its two neighbours name each other", () => {
    const bytes = giveWeapon(buildLevel(), PEDESTRIAN_0, 5).bytes;

    const removed = removeWeapon(bytes, WEAPON_6);

    assert.deepEqual(readInventory(removed, 32776), { weapons: [71160, 71016], isSound: true });
    assert.equal(readUint16(removed, 71160 + 28), 38242);
    assert.equal(readUint16(removed, 71016 + 30), 38386);
    assert.deepEqual(validateLevelLinks(removed), []);
  });

  it("leaves a pedestrian with no weapon when it takes the only one", () => {
    const removed = removeWeapon(removeWeapon(buildLevel(), WEAPON_6), WEAPON_4);

    assert.equal(readUint16(removed, 32776 + 58), 0);
    assert.deepEqual(readEntityList(removed, 3, 2), [32776, 59076]);
  });

  it("is the inverse of giveWeapon: the bytes are the original bytes", () => {
    const bytes = buildLevel();

    assert.deepEqual(removeWeapon(giveWeapon(bytes, PEDESTRIAN_1, 5).bytes, { kind: "weapon", index: 0 }), bytes);
    assert.deepEqual(removeWeapon(giveWeapon(bytes, PEDESTRIAN_0, 2).bytes, { kind: "weapon", index: 0 }), bytes);
  });

  it("throws when checkRemoveWeapon refuses", () => {
    assert.throws(() => removeWeapon(buildLevel(), WEAPON_9), /Cannot remove weapon 9: it has no owner/);
  });
});

describe("checkRemoveWeapon", () => {
  it("accepts a carried weapon", () => {
    assert.equal(checkRemoveWeapon(buildLevel(), WEAPON_4), null);
    assert.equal(checkRemoveWeapon(buildLevel(), WEAPON_6), null);
  });

  it("refuses a weapon on the ground and a slot that is not in use", () => {
    assert.equal(checkRemoveWeapon(buildLevel(), WEAPON_9), "it has no owner");
    assert.equal(checkRemoveWeapon(buildLevel(), { kind: "weapon", index: 1 }), "the slot is not in use");
  });

  it("refuses the weapon in the hand of the pedestrian: the picture of the pedestrian shows it", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 68, 38386);

    assert.equal(checkRemoveWeapon(bytes, WEAPON_4), "it is the current weapon of pedestrian 0");
    assert.equal(checkRemoveWeapon(bytes, WEAPON_6), null);
  });

  it("refuses a weapon that something else in the level names", () => {
    const byObjective = buildLevel();
    const byPedestrian = buildLevel();
    writeUint16(byObjective, 113974 + 2, 38458);
    writeUint16(byPedestrian, 32868 + 22, 38386);

    assert.equal(checkRemoveWeapon(byObjective, WEAPON_6), "objective 0 points to it");
    assert.equal(checkRemoveWeapon(byPedestrian, WEAPON_4), "pedestrian 1 (last enemy) points to it");
  });

  it("refuses a weapon that names a different entity at offset 22", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 71160 + 22, 94);

    assert.equal(checkRemoveWeapon(bytes, WEAPON_4), "it points to pedestrian 1 (link 22)");
  });

  it("refuses when the list of the weapons of the owner is not sound, or does not hold the weapon", () => {
    const broken = buildLevel();
    const stranger = buildLevel();
    writeUint16(broken, 71232 + 30, 2);
    writeUint16(stranger, 71340 + 32, 94);

    assert.equal(checkRemoveWeapon(broken, WEAPON_4), "the list of the weapons of pedestrian 0 has broken links");
    assert.equal(checkRemoveWeapon(stranger, WEAPON_9), "the list of the weapons of pedestrian 1 has broken links");
  });

  it("refuses a weapon that cannot leave the list of its tile", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(9, 9), 38386);

    assert.equal(checkRemoveWeapon(bytes, WEAPON_4), "it is also in the entity list of another tile");
  });
});
