import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildAnimation } from "../test-support/animation.js";
import {
  armPedestrian,
  buildEmptyLevel,
  listChangedPositions,
  objectAt,
  pedestrianAt,
  placeList,
  readUint16,
  vehicleAt,
  weaponAt,
  writeUint16,
} from "../test-support/game-level.js";
import { checkEntityField, readEntityFields, setEntityField } from "./game-fields.js";
import { validateLevelLinks } from "./game-links.js";

const ANIMATION = buildAnimation();
const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };
const OBJECT_2 = { kind: "object", index: 2 };
const WEAPON_9 = { kind: "weapon", index: 9 };

/*
  Tile (3, 2): weapon 6 (71232) -> weapon 4 (71160) -> pedestrian 0 (32776) -> vehicle 1 (56370) -> object 2 (59076).
  The pedestrian carries the weapons 4 and 6, walks to direction 2 (orientation 64, animation 100 + 8 + 2, frame 609),
  and has health 16, subtype 3 and group 2. Each carried weapon has the orientation of its owner.
  Tile (5, 7): weapon 9 (71340) on the ground, with 299 of ammunition.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [weaponAt(6), weaponAt(4), pedestrianAt(0), vehicleAt(1), objectAt(2)], [4, 4, 1, 2, 5]);
  placeList(bytes, 5, 7, [weaponAt(9)], [4]);
  armPedestrian(bytes, 32776, [71160, 71232]);
  writeUint16(bytes, 32776 + 14, 100);
  writeUint16(bytes, 32776 + 16, 609);
  writeUint16(bytes, 32776 + 18, 110);
  writeUint16(bytes, 32776 + 20, 16);
  bytes[32776 + 10] = 4;
  bytes[32776 + 11] = 16;
  bytes[32776 + 25] = 3;
  bytes[32776 + 28] = 2;
  [32776, 71160, 71232].forEach((offset) => writeUint16(bytes, offset + 26, 64));
  writeUint16(bytes, 56370 + 20, 0xffff);
  writeUint16(bytes, 71340 + 20, 299);

  return bytes;
};

describe("readEntityFields", () => {
  it("reads the fields of a pedestrian and names the entities of its links", () => {
    assert.deepEqual(readEntityFields(buildLevel(), PEDESTRIAN_0), {
      type: 1,
      subtype: 3,
      group: 2,
      flags10: 4,
      flags11: 16,
      baseAnim: 100,
      currentAnim: 110,
      currentFrame: 609,
      direction: 64,
      health: 16,
      links: [{ name: "equipment", target: "weapon 4" }],
    });
  });

  it("reads the health as a signed number, and gives no group to a kind that has none", () => {
    const fields = readEntityFields(buildLevel(), VEHICLE_1);

    assert.equal(fields.health, -1);
    assert.equal("group" in fields, false);
    assert.equal("flags10" in fields, false);
    assert.equal("flags11" in fields, false);
  });
});

describe("setEntityField for the direction", () => {
  it("turns a pedestrian that follows the rule: orientation, animation and frame, and the orientation of its weapons", () => {
    const bytes = buildLevel();

    const turned = setEntityField(bytes, PEDESTRIAN_0, "direction", 192, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, turned), [32792, 32794, 32802, 71186, 71258]);
    assert.deepEqual([16, 18, 26].map((field) => readUint16(turned, 32776 + field)), [625, 114, 192]);
    assert.deepEqual([readUint16(turned, 71186), readUint16(turned, 71258)], [192, 192]);
    assert.deepEqual(validateLevelLinks(turned), []);
  });

  it("gives the original bytes back with the inverse change", () => {
    const bytes = buildLevel();

    const back = setEntityField(setEntityField(bytes, PEDESTRIAN_0, "direction", 192, ANIMATION), PEDESTRIAN_0, "direction", 64, ANIMATION);

    assert.deepEqual(back, bytes);
  });

  it("writes only the orientation of a pedestrian that does not follow the rule, and of its weapons", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 18, 306);

    const turned = setEntityField(bytes, PEDESTRIAN_0, "direction", 192, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, turned), [32802, 71186, 71258]);
  });

  it("writes only the orientation of a vehicle, an object and a weapon on the ground", () => {
    const bytes = buildLevel();

    assert.deepEqual(listChangedPositions(bytes, setEntityField(bytes, VEHICLE_1, "direction", 32, ANIMATION)), [56396]);
    assert.deepEqual(listChangedPositions(bytes, setEntityField(bytes, OBJECT_2, "direction", 224, ANIMATION)), [59102]);
    assert.deepEqual(listChangedPositions(bytes, setEntityField(bytes, WEAPON_9, "direction", 255, ANIMATION)), [71366]);
  });

  it("writes both bytes of the orientation: a value above 255 of the file becomes the new value", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 26, 64842);

    const turned = setEntityField(bytes, VEHICLE_1, "direction", 128, ANIMATION);

    assert.deepEqual([turned[56396], turned[56397]], [128, 0]);
  });

  it("returns the bytes it received when the value is the value of the file, and never changes them", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    assert.equal(setEntityField(bytes, PEDESTRIAN_0, "direction", 64, ANIMATION), bytes);
    setEntityField(bytes, PEDESTRIAN_0, "direction", 0, ANIMATION);
    assert.deepEqual(bytes, copy);
  });
});

describe("setEntityField for the health", () => {
  it("writes the two bytes of the health, with a negative value as a signed number", () => {
    const bytes = buildLevel();

    const hurt = setEntityField(bytes, PEDESTRIAN_0, "health", -2);

    assert.deepEqual(listChangedPositions(bytes, hurt), [32796, 32797]);
    assert.deepEqual([hurt[32796], hurt[32797]], [0xfe, 0xff]);
    assert.equal(readEntityFields(hurt, PEDESTRIAN_0).health, -2);
  });

  it("writes the ammunition of a weapon on the ground", () => {
    const bytes = buildLevel();

    const loaded = setEntityField(bytes, WEAPON_9, "health", 1599);

    assert.deepEqual(listChangedPositions(bytes, loaded), [71360, 71361]);
    assert.equal(readUint16(loaded, 71360), 1599);
  });

  it("throws for a value that checkEntityField refuses", () => {
    assert.throws(() => setEntityField(buildLevel(), PEDESTRIAN_0, "health", 21), /Cannot change pedestrian 0: the health/);
  });
});

describe("checkEntityField", () => {
  it("accepts the health between the smallest and the largest value of the kind in the game files", () => {
    const bytes = buildLevel();
    const accepted = [
      [PEDESTRIAN_0, -13],
      [PEDESTRIAN_0, 20],
      [VEHICLE_1, -1],
      [VEHICLE_1, 600],
      [OBJECT_2, -2],
      [OBJECT_2, 100],
      [WEAPON_9, 0],
      [WEAPON_9, 9999],
    ];

    assert.deepEqual(accepted.map(([ref, value]) => checkEntityField(bytes, ref, "health", value)), new Array(8).fill(null));
  });

  it("refuses the health outside that range, with the range in the reason", () => {
    const bytes = buildLevel();

    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "health", -14), "the health of a pedestrian must be a whole number from -13 to 20");
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "health", 21), "the health of a pedestrian must be a whole number from -13 to 20");
    assert.equal(checkEntityField(bytes, VEHICLE_1, "health", 601), "the health of a vehicle must be a whole number from -1 to 600");
    assert.equal(checkEntityField(bytes, OBJECT_2, "health", -3), "the health of an object must be a whole number from -2 to 100");
    assert.equal(checkEntityField(bytes, WEAPON_9, "health", 10000), "the ammunition of a weapon must be a whole number from 0 to 9999");
    assert.equal(checkEntityField(bytes, WEAPON_9, "health", 1.5), "the ammunition of a weapon must be a whole number from 0 to 9999");
  });

  it("accepts a direction from 0 to 255 and refuses the others", () => {
    const bytes = buildLevel();

    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", 0), null);
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", 255), null);
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", 256), "the direction must be a whole number from 0 to 255");
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", -1), "the direction must be a whole number from 0 to 255");
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", NaN), "the direction must be a whole number from 0 to 255");
  });

  it("refuses a slot that is not in use and a field that the editor does not know", () => {
    const bytes = buildLevel();

    assert.equal(checkEntityField(bytes, { kind: "pedestrian", index: 7 }, "health", 5), "the slot is not in use");
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "group", 4), "the editor cannot change this field");
  });

  it("refuses the direction of a pedestrian whose list of weapons has broken links", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 71232 + 32, 0);

    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "direction", 0), "the list of its weapons has broken links");
    assert.equal(checkEntityField(bytes, PEDESTRIAN_0, "health", 5), null);
  });
});
