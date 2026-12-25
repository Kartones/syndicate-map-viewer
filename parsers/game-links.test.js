import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  countSlots,
  entityOffset,
  entityRefAt,
  findFreeSlot,
  findReferences,
  validateLevelLinks,
} from "./game-links.js";
import {
  buildEmptyLevel,
  objectAt,
  pedestrianAt,
  placeList,
  tableEntryAt,
  vehicleAt,
  weaponAt,
  writeUint16,
} from "../test-support/game-level.js";

const PED = 1;
const VEHICLE = 2;
const WEAPON = 4;
const OBJECT = 5;

// Tile (3, 2): pedestrian 0 -> vehicle 1 -> object 2. Tile (5, 7): weapon 4.
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [pedestrianAt(0), vehicleAt(1), objectAt(2)], [PED, VEHICLE, OBJECT]);
  placeList(bytes, 5, 7, [weaponAt(4)], [WEAPON]);

  return bytes;
};

describe("entityOffset and entityRefAt", () => {
  it("give the file offset of a slot of each array", () => {
    assert.equal(entityOffset({ kind: "pedestrian", index: 2 }), 32960);
    assert.equal(entityOffset({ kind: "vehicle", index: 1 }), 56370);
    assert.equal(entityOffset({ kind: "object", index: 399 }), 70986);
    assert.equal(entityOffset({ kind: "weapon", index: 3 }), 71124);
  });

  it("refuse a kind that does not exist and an index that is not a whole number from 0 to the last slot", () => {
    const bad = [["pedestrian", 256], ["vehicle", 64], ["object", 400], ["weapon", 512], ["pedestrian", -1], ["pedestrian", 1.5], ["pedestrian", "1"], ["tree", 0]];

    bad.forEach(([kind, index]) => assert.throws(() => entityOffset({ kind, index }), /not a slot of the level file/, `${kind} ${index}`));
    assert.throws(() => entityOffset(null), /not a slot of the level file/);
  });

  it("find the slot of a file offset, and nothing for an offset that is not the start of a slot", () => {
    assert.deepEqual(entityRefAt(32960), { kind: "pedestrian", index: 2 });
    assert.deepEqual(entityRefAt(56328), { kind: "vehicle", index: 0 });
    assert.deepEqual(entityRefAt(89412), { kind: "weapon", index: 511 });
    assert.equal(entityRefAt(32961), null);
    assert.equal(entityRefAt(32775), null);
    assert.equal(entityRefAt(89448), null);
    assert.equal(entityRefAt(0), null);
  });
});

describe("validateLevelLinks", () => {
  it("finds nothing in a level with correct lists, and in an empty level", () => {
    assert.deepEqual(validateLevelLinks(buildLevel()), []);
    assert.deepEqual(validateLevelLinks(buildEmptyLevel()), []);
  });

  it("finds a first entity of a list that has a previous link", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 2, 94);

    assert.deepEqual(validateLevelLinks(bytes), [{ type: "head-prev", offset: 32776 }]);
  });

  it("finds a previous link that does not point back", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 59076 + 2, 2);

    assert.deepEqual(validateLevelLinks(bytes), [{ type: "broken-prev", offset: 59076 }]);
  });

  it("finds an entity in the list of a tile that is not the tile of its coordinates", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 4, 4 * 256);

    assert.deepEqual(validateLevelLinks(bytes), [{ type: "wrong-tile", offset: 56370 }]);
  });

  it("finds an unused slot in a list", () => {
    const bytes = buildLevel();
    bytes[59076 + 24] = 0;

    assert.deepEqual(validateLevelLinks(bytes), [{ type: "unused-in-list", offset: 59076 }]);
  });

  it("finds a used entity that no list holds", () => {
    const bytes = buildLevel();
    bytes[pedestrianAt(9) + 24] = PED;

    assert.deepEqual(validateLevelLinks(bytes), [{ type: "unreachable", offset: 33604 }]);
  });

  it("finds a table entry and a next link that do not point to a slot, and stops there", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(9, 9), 3);
    writeUint16(bytes, 71160, 5);

    assert.deepEqual(validateLevelLinks(bytes), [
      { type: "bad-link", offset: 71160 },
      { type: "bad-link", offset: tableEntryAt(9, 9) },
    ]);
  });

  it("finds a list that comes back to an entity, and ends", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 59076, 2);

    assert.deepEqual(validateLevelLinks(bytes), [
      { type: "loop", offset: 59076 },
    ]);
  });

  it("finds an entity that two lists hold", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(3, 3), 71160 - 32774);

    assert.deepEqual(validateLevelLinks(bytes), [
      { type: "wrong-tile", offset: 71160 },
      { type: "in-two-lists", offset: 71160 },
    ]);
  });
});

describe("findReferences", () => {
  it("finds no reference in a level where nothing points to the entity", () => {
    assert.deepEqual(findReferences(buildLevel(), 56370), []);
  });

  it("does not count the list links of the tile", () => {
    assert.deepEqual(findReferences(buildLevel(), 32776), []);
  });

  it("finds the link fields of the used pedestrians, vehicles and weapons", () => {
    const bytes = buildLevel();
    const target = 56370 - 32774;
    bytes[pedestrianAt(7) + 24] = PED;
    bytes[vehicleAt(3) + 24] = VEHICLE;
    bytes[weaponAt(9) + 24] = WEAPON;
    writeUint16(bytes, pedestrianAt(7) + 36, target);
    writeUint16(bytes, pedestrianAt(7) + 58, target);
    writeUint16(bytes, vehicleAt(3) + 28, target);
    writeUint16(bytes, weaponAt(9) + 32, target);

    assert.deepEqual(findReferences(bytes, 56370), [
      "pedestrian 7 (vehicle)",
      "pedestrian 7 (equipment)",
      "vehicle 3 (passenger)",
      "weapon 9 (owner)",
    ]);
  });

  it("finds each known link field of a pedestrian", () => {
    const fields = [22, 32, 34, 36, 42, 44, 58, 68];
    const counts = fields.map((field) => {
      const bytes = buildLevel();
      writeUint16(bytes, 32776 + field, 59076 - 32774);

      return findReferences(bytes, 59076).length;
    });

    assert.deepEqual(counts, [1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it("ignores a link field of an unused slot and a field that is not a link", () => {
    const bytes = buildLevel();
    writeUint16(bytes, pedestrianAt(7) + 36, 56370 - 32774);
    writeUint16(bytes, 32776 + 30, 56370 - 32774);
    writeUint16(bytes, 32776 + 46, 56370 - 32774);

    assert.deepEqual(findReferences(bytes, 56370), []);
  });

  it("finds a scenario entry and an objective that name the entity", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 97128 + 5 * 8 + 2, 56370 - 32774);
    writeUint16(bytes, 113974 + 2 * 14 + 2, 56370 - 32774);

    assert.deepEqual(findReferences(bytes, 56370), ["scenario 5", "objective 2"]);
  });
});

describe("findReferences for the task records", () => {
  const VEHICLE_1_LINK = 56370 - 32774;

  it("finds each order that names the entity in its first number: kind 1 with the second kinds 4 and 9, and the kinds 8, 9 and 10", () => {
    const bytes = buildLevel();
    [[3, 1, 4], [5, 1, 9], [6, 8, 0], [9, 9, 0], [12, 10, 4]].forEach(([index, kind, second]) => {
      const offset = 114090 + index * 15;

      bytes[offset + 5] = 255;
      bytes[offset + 7] = kind;
      bytes[offset + 8] = second;
      writeUint16(bytes, offset + 9, VEHICLE_1_LINK);
    });

    assert.deepEqual(findReferences(bytes, 56370), ["task record 3", "task record 5", "task record 6", "task record 9", "task record 12"]);
  });

  it("ignores an order whose first number is not a link, a free record and the other two numbers", () => {
    const bytes = buildLevel();
    const write = (index, player, flags, kind, second, field) => {
      const offset = 114090 + index * 15;

      bytes[offset + 5] = player;
      bytes[offset + 6] = flags;
      bytes[offset + 7] = kind;
      bytes[offset + 8] = second;
      writeUint16(bytes, offset + field, VEHICLE_1_LINK);
    };

    write(1, 255, 0, 7, 0, 9);
    write(2, 255, 0, 1, 3, 9);
    write(3, 255, 0, 3, 0, 9);
    write(4, 0, 0, 8, 0, 9);
    write(5, 255, 64, 8, 0, 9);
    write(6, 255, 0, 8, 0, 11);
    write(7, 255, 0, 8, 0, 13);

    assert.deepEqual(findReferences(bytes, 56370), []);
  });

  it("finds the default order, record 0", () => {
    const bytes = buildLevel();
    bytes[114090 + 5] = 255;
    bytes[114090 + 7] = 8;
    writeUint16(bytes, 114090 + 9, 32776 - 32774);

    assert.deepEqual(findReferences(bytes, 32776), ["task record 0"]);
  });
});

describe("countSlots", () => {
  it("counts the slots in use and all the slots of the array of a kind", () => {
    assert.deepEqual(countSlots(buildLevel(), "pedestrian"), { used: 1, total: 256 });
    assert.deepEqual(countSlots(buildLevel(), "vehicle"), { used: 1, total: 64 });
    assert.deepEqual(countSlots(buildLevel(), "object"), { used: 1, total: 400 });
    assert.deepEqual(countSlots(buildEmptyLevel(), "weapon"), { used: 0, total: 512 });
  });
});

describe("findFreeSlot", () => {
  it("returns the lowest slot of the kind whose bytes are all 0", () => {
    assert.deepEqual(findFreeSlot(buildLevel(), "pedestrian"), { kind: "pedestrian", index: 1 });
    assert.deepEqual(findFreeSlot(buildLevel(), "vehicle"), { kind: "vehicle", index: 0 });
    assert.deepEqual(findFreeSlot(buildLevel(), "object"), { kind: "object", index: 0 });
  });

  it("uses a hole before the last used slot", () => {
    const bytes = buildLevel();
    bytes[pedestrianAt(1) + 24] = PED;
    bytes[pedestrianAt(3) + 24] = PED;

    assert.deepEqual(findFreeSlot(bytes, "pedestrian"), { kind: "pedestrian", index: 2 });
  });

  it("does not use a slot with type 0 that has a byte that is not 0", () => {
    const bytes = buildLevel();
    bytes[vehicleAt(0) + 41] = 9;

    assert.deepEqual(findFreeSlot(bytes, "vehicle"), { kind: "vehicle", index: 2 });
  });

  it("does not use a slot that a table entry or a next link names", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(50, 100), pedestrianAt(1) - 32774);
    writeUint16(bytes, weaponAt(4), pedestrianAt(2) - 32774);

    assert.deepEqual(findFreeSlot(bytes, "pedestrian"), { kind: "pedestrian", index: 3 });
  });

  it("returns null when each slot of the kind is in use", () => {
    const bytes = buildEmptyLevel();

    for (let slot = 0; slot < 64; slot++) {
      bytes[vehicleAt(slot) + 24] = VEHICLE;
    }

    assert.equal(findFreeSlot(bytes, "vehicle"), null);
    assert.deepEqual(findFreeSlot(bytes, "object"), { kind: "object", index: 0 });
  });
});
