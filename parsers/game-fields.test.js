import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { addRuleAnimations, buildAnimation } from "../test-support/animation.js";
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
import { checkEntityField, describeTurn, readEntityFields, setEntityField } from "./game-fields.js";
import { validateLevelLinks } from "./game-links.js";

const ANIMATION = addRuleAnimations(buildAnimation());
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

  it("returns the bytes it received when the value is the value of the file, and never changes them", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    assert.equal(setEntityField(bytes, PEDESTRIAN_0, "direction", 64, ANIMATION), bytes);
    setEntityField(bytes, PEDESTRIAN_0, "direction", 0, ANIMATION);
    assert.deepEqual(bytes, copy);
  });
});

const VEHICLE_2 = { kind: "vehicle", index: 2 };
const VEHICLE_3 = { kind: "vehicle", index: 3 };

/*
  The level of buildLevel, where vehicle 1 (56370) is a regular car (subtype 13) that points to larger rows, with
  the animation 446 on its second frame 2001, and object 2 (59076) is a closed door (subtype 12) with the base
  animation 1077 and the frame 3000. Tile (9, 9): vehicle 2 (56412), a train head, and vehicle 3 (56454), a train
  car that follows vehicle 2 through its link at +32.
*/
const buildRuleLevel = () => {
  const bytes = buildLevel();

  bytes[56370 + 25] = 13;
  writeUint16(bytes, 56370 + 16, 2001);
  writeUint16(bytes, 56370 + 18, 446);
  bytes[59076 + 25] = 12;
  writeUint16(bytes, 59076 + 14, 1077);
  writeUint16(bytes, 59076 + 16, 3000);
  writeUint16(bytes, 59076 + 18, 1077);
  placeList(bytes, 9, 9, [vehicleAt(2), vehicleAt(3)], [2, 2]);
  bytes[56412 + 25] = 5;
  bytes[56454 + 25] = 9;
  writeUint16(bytes, 56454 + 32, 56412 - 32774);

  return bytes;
};

describe("setEntityField for the direction of a vehicle", () => {
  it("writes the orientation, the animation of the game rule and the first frame of that animation", () => {
    const bytes = buildRuleLevel();

    const turned = setEntityField(bytes, VEHICLE_1, "direction", 64, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, turned), [56386, 56388, 56396]);
    assert.deepEqual([16, 18, 26].map((field) => readUint16(turned, 56370 + field)), [2010, 448, 64]);
    assert.deepEqual(validateLevelLinks(turned), []);
  });

  it("turns a vehicle that carries pedestrians and changes no byte of them: in the game files their directions have no relation", () => {
    const bytes = buildRuleLevel();
    writeUint16(bytes, 56370 + 28, 2);
    writeUint16(bytes, 32776 + 36, 23596);
    bytes[32776 + 10] = 5;

    assert.equal(checkEntityField(bytes, VEHICLE_1, "direction", 192, ANIMATION), null);

    const turned = setEntityField(bytes, VEHICLE_1, "direction", 192, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, turned), [56386, 56388, 56396]);
    assert.deepEqual([32776, 71160, 71232].map((offset) => readUint16(turned, offset + 26)), [64, 64, 64]);
  });

  it("gives the first frame of the animation after a turn and a turn back: only the frame differs from the start", () => {
    const bytes = buildRuleLevel();

    const back = setEntityField(setEntityField(bytes, VEHICLE_1, "direction", 192, ANIMATION), VEHICLE_1, "direction", 0, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, back), [56386]);
    assert.equal(readUint16(back, 56386), 2000);
  });

  it("gives the original bytes back when the vehicle was on the first frame of its animation", () => {
    const bytes = buildRuleLevel();
    writeUint16(bytes, 56370 + 16, 2000);

    const back = setEntityField(setEntityField(bytes, VEHICLE_1, "direction", 128, ANIMATION), VEHICLE_1, "direction", 0, ANIMATION);

    assert.deepEqual(back, bytes);
  });

  it("writes both bytes of the orientation: a value above 255 of the file becomes the new value", () => {
    const bytes = buildRuleLevel();
    writeUint16(bytes, 56370 + 26, 64842);

    const turned = setEntityField(bytes, VEHICLE_1, "direction", 128, ANIMATION);

    assert.deepEqual([turned[56396], turned[56397]], [128, 0]);
  });

  it("accepts only the four orientations that the game gives to a vehicle", () => {
    const bytes = buildRuleLevel();

    assert.deepEqual([0, 64, 128, 192].map((value) => checkEntityField(bytes, VEHICLE_1, "direction", value, ANIMATION)), [null, null, null, null]);
    assert.deepEqual([32, 63, 255, 256, -64, 1.5].map((value) => checkEntityField(bytes, VEHICLE_1, "direction", value, ANIMATION)), Array(6).fill("the direction of a vehicle must be 0, 64, 128 or 192"));
  });

  it("refuses a vehicle of a train, with the vehicle that it follows or that follows it", () => {
    const bytes = buildRuleLevel();

    assert.equal(checkEntityField(bytes, VEHICLE_3, "direction", 64, ANIMATION), "it is part of a train: it follows vehicle 2");
    assert.equal(checkEntityField(bytes, VEHICLE_2, "direction", 64, ANIMATION), "it is part of a train: vehicle 3 follows it");
  });

  it("refuses a subtype with no rule, an animation that the tables do not hold and a turn without the tables", () => {
    const bytes = buildRuleLevel();
    const police = buildRuleLevel();
    police[56370 + 25] = 36;
    bytes[56370 + 25] = 21;

    assert.equal(checkEntityField(bytes, VEHICLE_1, "direction", 64, ANIMATION), "no picture rule is known for the vehicle subtype 21");
    assert.equal(checkEntityField(police, VEHICLE_1, "direction", 64, ANIMATION), "the animation 472 is not in the animation tables");
    assert.equal(checkEntityField(buildRuleLevel(), VEHICLE_1, "direction", 64), "the animation tables are not loaded");
    assert.throws(() => setEntityField(bytes, VEHICLE_1, "direction", 64, ANIMATION), /Cannot change vehicle 1: no picture rule/);
  });
});

describe("setEntityField for the direction of an object", () => {
  it("writes the orientation, and the animation and the frame of the other picture of a door", () => {
    const bytes = buildRuleLevel();

    const turned = setEntityField(bytes, OBJECT_2, "direction", 64, ANIMATION);

    assert.deepEqual(listChangedPositions(bytes, turned), [59092, 59094, 59102]);
    assert.deepEqual([16, 18, 26].map((field) => readUint16(turned, 59076 + field)), [3010, 1078, 64]);
    assert.deepEqual(setEntityField(turned, OBJECT_2, "direction", 0, ANIMATION), bytes);
  });

  it("writes only the orientation when the picture stays", () => {
    const bytes = buildRuleLevel();

    assert.deepEqual(listChangedPositions(bytes, setEntityField(bytes, OBJECT_2, "direction", 128, ANIMATION)), [59102]);
    assert.deepEqual(listChangedPositions(bytes, setEntityField(bytes, OBJECT_2, "direction", 31, ANIMATION)), [59102]);
  });

  it("refuses a traffic light, an object with no direction and a subtype with no rule", () => {
    const withSubtype = (subtype) => {
      const bytes = buildRuleLevel();
      bytes[59076 + 25] = subtype;

      return checkEntityField(bytes, OBJECT_2, "direction", 64, ANIMATION);
    };

    assert.deepEqual([5, 8].map(withSubtype), Array(2).fill("the direction byte of a traffic light is a timer, not a direction"));
    assert.deepEqual([22, 25, 31].map(withSubtype), Array(3).fill("the game code gives this object one picture for each direction"));
    assert.deepEqual([11, 17, 28].map(withSubtype), [11, 17, 28].map((subtype) => `no picture rule is known for the object subtype ${subtype}`));
  });

  it("refuses a direction outside 0 to 255 and an animation that the tables do not hold", () => {
    const bytes = buildRuleLevel();
    writeUint16(bytes, 59076 + 14, 1085);

    assert.equal(checkEntityField(buildRuleLevel(), OBJECT_2, "direction", 256, ANIMATION), "the direction must be a whole number from 0 to 255");
    assert.equal(checkEntityField(bytes, OBJECT_2, "direction", 64, ANIMATION), "the animation 1086 is not in the animation tables");
  });
});

describe("the direction of a weapon", () => {
  it("is refused: the game sets the picture of a weapon on the ground from its subtype", () => {
    assert.equal(
      checkEntityField(buildLevel(), WEAPON_9, "direction", 64, ANIMATION),
      "the game sets the picture of a weapon on the ground from its subtype, so it has no direction"
    );
  });
});

describe("describeTurn", () => {
  it("gives the reason why an entity cannot turn, or null", () => {
    const bytes = buildRuleLevel();

    assert.equal(describeTurn(bytes, PEDESTRIAN_0, ANIMATION).reason, null);
    assert.equal(describeTurn(bytes, VEHICLE_1, ANIMATION).reason, null);
    assert.equal(describeTurn(bytes, OBJECT_2, ANIMATION).reason, null);
    assert.equal(describeTurn(bytes, VEHICLE_3, ANIMATION).reason, "it is part of a train: it follows vehicle 2");
    assert.equal(describeTurn(bytes, WEAPON_9, ANIMATION).reason, "the game sets the picture of a weapon on the ground from its subtype, so it has no direction");
  });

  it("tells if the picture turns with the direction", () => {
    const bytes = buildRuleLevel();
    const stray = buildRuleLevel();
    writeUint16(stray, 32776 + 18, 306);

    assert.deepEqual([PEDESTRIAN_0, VEHICLE_1, OBJECT_2].map((ref) => describeTurn(bytes, ref, ANIMATION).turnsPicture), [true, true, true]);
    assert.equal(describeTurn(stray, PEDESTRIAN_0, ANIMATION).turnsPicture, false);
    assert.equal(describeTurn(bytes, VEHICLE_3, ANIMATION).turnsPicture, false);
  });
});

describe("the health of a vehicle", () => {
  it("is refused for a vehicle in a normal state, with the value that the game sets from the subtype", () => {
    const bytes = buildRuleLevel();

    assert.equal(
      checkEntityField(bytes, VEHICLE_1, "health", 20),
      "the game sets the health of this vehicle to 30 from its subtype when the level starts"
    );
    assert.equal(checkEntityField(bytes, VEHICLE_2, "health", 100), "the game sets the health of this vehicle to 100 from its subtype when the level starts");
  });

  it("is accepted for a vehicle that burns and for a wreck, which the game does not reset", () => {
    const bytes = buildRuleLevel();
    bytes[56370 + 25] = 16;

    assert.equal(checkEntityField(bytes, VEHICLE_1, "health", -1), null);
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
