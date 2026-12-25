import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkClone, checkDelete, checkMove, cloneEntity, deleteEntity, moveEntity } from "./game-edit.js";
import { findReferences, validateLevelLinks } from "./game-links.js";
import { enterVehicle } from "./game-occupants.js";
import {
  armPedestrian,
  buildEmptyLevel,
  listChangedPositions,
  objectAt,
  pedestrianAt,
  placeList,
  readTileList,
  readUint16,
  tableEntryAt,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../test-support/game-level.js";
import { armSeatPedestrian, buildSeatLevel } from "../test-support/occupants.js";

const PED = 1;
const VEHICLE = 2;
const WEAPON = 4;
const OBJECT = 5;
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };
const OBJECT_2 = { kind: "object", index: 2 };
const WEAPON_4 = { kind: "weapon", index: 4 };

/*
  Tile (3, 2): pedestrian 0 (offset 32776, link 2) -> vehicle 1 (56370, link 23596) -> object 2 (59076, link 26302).
  Tile (5, 7): weapon 4 (71160, link 38386). Each one is at the centre of its tile, at altitude 128.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [pedestrianAt(0), vehicleAt(1), objectAt(2)], [PED, VEHICLE, OBJECT]);
  placeList(bytes, 5, 7, [weaponAt(4)], [WEAPON]);

  return bytes;
};

const readCoordinates = (bytes, offset) => [readUint16(bytes, offset + 4), readUint16(bytes, offset + 6), readUint16(bytes, offset + 8)];
const readLinks = (bytes, offset) => [readUint16(bytes, offset), readUint16(bytes, offset + 2)];

describe("moveEntity", () => {
  it("writes only the coordinates when the entity stays on its tile", () => {
    const bytes = buildLevel();

    const moved = moveEntity(bytes, VEHICLE_1, { tileI: 770, tileJ: 767, tileK: 256 });

    assert.deepEqual(readCoordinates(moved, 56370), [770, 767, 256]);
    assert.deepEqual(listChangedPositions(bytes, moved), [56374, 56376, 56378, 56379]);
  });

  it("does not change the bytes it receives, and returns them when the position is the same", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    moveEntity(bytes, VEHICLE_1, { tileI: 2000, tileJ: 3000, tileK: 0 });

    assert.deepEqual(bytes, copy);
    assert.equal(moveEntity(bytes, VEHICLE_1, { tileI: 896, tileJ: 640, tileK: 128 }), bytes);
  });

  it("moves the only entity of a tile to an empty tile: both table entries change", () => {
    const moved = moveEntity(buildLevel(), WEAPON_4, { tileI: 6 * 256, tileJ: 7 * 256 + 255, tileK: 128 });

    assert.equal(readUint16(moved, tableEntryAt(5, 7)), 0);
    assert.equal(readUint16(moved, tableEntryAt(6, 7)), 38386);
    assert.deepEqual(readLinks(moved, 71160), [0, 0]);
    assert.deepEqual(readCoordinates(moved, 71160), [1536, 2047, 128]);
    assert.deepEqual(validateLevelLinks(moved), []);
  });

  it("takes the first entity out of a list: the table names the second one, which has no previous link", () => {
    const moved = moveEntity(buildLevel(), PEDESTRIAN_0, { tileI: 256, tileJ: 256, tileK: 128 });

    assert.equal(readUint16(moved, tableEntryAt(3, 2)), 23596);
    assert.deepEqual(readLinks(moved, 56370), [26302, 0]);
    assert.deepEqual(readLinks(moved, 59076), [0, 23596]);
    assert.equal(readUint16(moved, tableEntryAt(1, 1)), 2);
    assert.deepEqual(readLinks(moved, 32776), [0, 0]);
  });

  it("takes a middle entity out of a list: its neighbours link to each other", () => {
    const moved = moveEntity(buildLevel(), VEHICLE_1, { tileI: 256, tileJ: 256, tileK: 128 });

    assert.equal(readUint16(moved, tableEntryAt(3, 2)), 2);
    assert.deepEqual(readLinks(moved, 32776), [26302, 0]);
    assert.deepEqual(readLinks(moved, 59076), [0, 2]);
  });

  it("takes the last entity out of a list: the one before it has no next link", () => {
    const moved = moveEntity(buildLevel(), OBJECT_2, { tileI: 256, tileJ: 256, tileK: 128 });

    assert.deepEqual(readLinks(moved, 32776), [23596, 0]);
    assert.deepEqual(readLinks(moved, 56370), [0, 2]);
    assert.deepEqual(readLinks(moved, 59076), [0, 0]);
  });

  it("puts the entity first in the list of a tile that has entities", () => {
    const moved = moveEntity(buildLevel(), WEAPON_4, { tileI: 3 * 256 + 10, tileJ: 2 * 256 + 20, tileK: 0 });

    assert.equal(readUint16(moved, tableEntryAt(3, 2)), 38386);
    assert.deepEqual(readLinks(moved, 71160), [2, 0]);
    assert.deepEqual(readLinks(moved, 32776), [23596, 38386]);
    assert.equal(readUint16(moved, tableEntryAt(5, 7)), 0);
    assert.deepEqual(readTileList(moved, 3, 2), [71160, 32776, 56370, 59076]);
    assert.deepEqual(validateLevelLinks(moved), []);
  });

  it("gives the original bytes when the first entity of a list moves away and back", () => {
    const bytes = buildLevel();
    const away = moveEntity(bytes, PEDESTRIAN_0, { tileI: 5000, tileJ: 6000, tileK: 256 });

    assert.deepEqual(moveEntity(away, PEDESTRIAN_0, { tileI: 896, tileJ: 640, tileK: 128 }), bytes);
  });

  it("puts an entity that was not first at the start of its list when it moves away and back", () => {
    const bytes = buildLevel();
    const away = moveEntity(bytes, OBJECT_2, { tileI: 5000, tileJ: 6000, tileK: 256 });
    const back = moveEntity(away, OBJECT_2, { tileI: 896, tileJ: 640, tileK: 128 });

    assert.deepEqual(readTileList(back, 3, 2), [59076, 32776, 56370]);
    assert.deepEqual(readCoordinates(back, 59076), [896, 640, 128]);
    assert.deepEqual(validateLevelLinks(back), []);
  });

  it("rejects a move that checkMove refuses", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 2, 0);

    assert.throws(() => moveEntity(bytes, OBJECT_2, { tileI: 0, tileJ: 0, tileK: 0 }), /broken links/);
    assert.throws(() => moveEntity(bytes, WEAPON_4, { tileI: 128 * 256, tileJ: 0, tileK: 0 }), /outside/);
  });
});

describe("deleteEntity", () => {
  it("takes the entity out of its list and writes 0 to its whole slot", () => {
    const bytes = buildLevel();
    bytes.fill(0xee, 56370 + 10, 56370 + 24);
    bytes.fill(0xee, 56370 + 25, 56370 + 42);
    writeUint16(bytes, 56370 + 22, 0);
    writeUint16(bytes, 56370 + 28, 0);
    writeUint16(bytes, 56370 + 32, 0);

    const deleted = deleteEntity(bytes, VEHICLE_1);

    assert.deepEqual([...deleted.slice(56370, 56370 + 42)], new Array(42).fill(0));
    assert.deepEqual(readTileList(deleted, 3, 2), [32776, 59076]);
    assert.deepEqual(readLinks(deleted, 32776), [26302, 0]);
    assert.deepEqual(readLinks(deleted, 59076), [0, 2]);
    assert.deepEqual(validateLevelLinks(deleted), []);
  });

  it("changes nothing outside the slot, the links of its neighbours and the table", () => {
    const bytes = buildLevel();
    const deleted = deleteEntity(bytes, PEDESTRIAN_0);
    const outside = listChangedPositions(bytes, deleted).filter((position) => position < 32776 || position >= 32868);

    // table entry of tile (3, 2): 6 + (2 * 128 + 3) * 2 = 524, link 2 -> 23596. Previous link of the vehicle: 2 -> 0.
    assert.deepEqual(outside, [524, 525, 56372]);
    assert.equal(readUint16(deleted, 524), 23596);
  });

  it("empties the table entry when the entity was the only one of its tile, and keeps the bytes it receives", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    const deleted = deleteEntity(bytes, WEAPON_4);

    assert.equal(readUint16(deleted, tableEntryAt(5, 7)), 0);
    assert.deepEqual([...deleted.slice(71160, 71196)], new Array(36).fill(0));
    assert.deepEqual(bytes, copy);
  });

  it("rejects a delete that checkDelete refuses", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);

    assert.throws(() => deleteEntity(bytes, VEHICLE_1), /pedestrian 0 \(vehicle\)/);
  });
});

describe("checkMove", () => {
  const sameTile = { tileI: 900, tileJ: 650, tileK: 128 };

  it("accepts a move inside the map for an entity with correct links", () => {
    assert.equal(checkMove(buildLevel(), VEHICLE_1, sameTile, MAP_SIZE), null);
    assert.equal(checkMove(buildLevel(), VEHICLE_1, { tileI: 126 * 256 + 255, tileJ: 94 * 256 + 255, tileK: 11 * 128 + 127 }, MAP_SIZE), null);
    assert.equal(checkMove(buildLevel(), VEHICLE_1, { ...sameTile, tileK: 1536 }, MAP_SIZE), null);
  });

  it("refuses a position outside the columns, the rows or the levels of the map", () => {
    const outside = [
      { tileI: 128 * 256, tileJ: 0, tileK: 0 },
      { tileI: 0, tileJ: 96 * 256, tileK: 0 },
      { tileI: 0, tileJ: 0, tileK: 1537 },
      { tileI: -1, tileJ: 0, tileK: 0 },
      { tileI: 0, tileJ: 0.5, tileK: 0 },
    ];

    outside.forEach((position) => {
      assert.equal(checkMove(buildLevel(), VEHICLE_1, position, MAP_SIZE), "the position is outside the map", JSON.stringify(position));
    });
    assert.equal(checkMove(buildLevel(), VEHICLE_1, { tileI: 2 * 256, tileJ: 0, tileK: 0 }, { xSize: 2, ySize: 12, zSize: 96 }), "the position is outside the map");
  });

  it("refuses an unused slot", () => {
    assert.equal(checkMove(buildLevel(), { kind: "object", index: 9 }, sameTile, MAP_SIZE), "the slot is not in use");
  });

  it("refuses an entity that the list of its tile does not hold", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 71160 + 4, 9 * 256);

    assert.equal(checkMove(bytes, WEAPON_4, sameTile, MAP_SIZE), "it is not in the entity list of its tile");
  });

  it("refuses an entity when a link of its list, up to the entity after it, is wrong", () => {
    const brokenBefore = buildLevel();
    const brokenAfter = buildLevel();
    const unusedNeighbour = buildLevel();
    writeUint16(brokenBefore, 56370 + 2, 0);
    writeUint16(brokenAfter, 59076 + 2, 2);
    unusedNeighbour[32776 + 24] = 0;

    assert.equal(checkMove(brokenBefore, OBJECT_2, sameTile, MAP_SIZE), "the entity list of its tile has broken links");
    assert.equal(checkMove(brokenAfter, VEHICLE_1, sameTile, MAP_SIZE), "the entity list of its tile has broken links");
    assert.equal(checkMove(unusedNeighbour, VEHICLE_1, sameTile, MAP_SIZE), "the entity list of its tile has broken links");
    assert.equal(checkMove(brokenAfter, PEDESTRIAN_0, sameTile, MAP_SIZE), null);
  });

  it("refuses an entity that the list of a second tile also holds", () => {
    const fromTable = buildLevel();
    const fromEntity = buildLevel();
    writeUint16(fromTable, tableEntryAt(100, 100), 23596);
    writeUint16(fromEntity, 71160, 23596);

    assert.equal(checkMove(fromTable, VEHICLE_1, sameTile, MAP_SIZE), "it is also in the entity list of another tile");
    assert.equal(checkMove(fromEntity, VEHICLE_1, sameTile, MAP_SIZE), "it is also in the entity list of another tile");
    assert.equal(checkDelete(fromEntity, VEHICLE_1), "it is also in the entity list of another tile");
    assert.equal(checkMove(fromEntity, OBJECT_2, sameTile, MAP_SIZE), null);
  });

  it("refuses an entity when the list of a second tile holds the entity after it, whose previous link must change", () => {
    const fromTable = buildLevel();
    const fromEntity = buildLevel();
    writeUint16(fromTable, tableEntryAt(100, 100), 23596);
    writeUint16(fromEntity, 71160, 23596);
    const reason = "vehicle 1, the next entity of its tile, is also in the entity list of another tile";

    assert.equal(checkMove(fromTable, PEDESTRIAN_0, sameTile, MAP_SIZE), reason);
    assert.equal(checkMove(fromEntity, PEDESTRIAN_0, sameTile, MAP_SIZE), reason);
    assert.equal(checkDelete(fromTable, PEDESTRIAN_0), reason);
    assert.throws(() => moveEntity(fromTable, PEDESTRIAN_0, { tileI: 1200, tileJ: 650, tileK: 128 }), /the next entity of its tile/);
  });

  it("accepts a clone of that entity, because the source stays in its list", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(100, 100), 23596);

    assert.equal(checkClone(bytes, PEDESTRIAN_0, { tileI: 1200, tileJ: 650, tileK: 128 }, MAP_SIZE), null);
  });

  it("refuses a pedestrian that is inside a vehicle, and accepts the vehicle that carries it", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);
    writeUint16(bytes, 56370 + 28, 2);

    assert.equal(checkMove(bytes, PEDESTRIAN_0, sameTile, MAP_SIZE), "it is inside vehicle 1");
    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), null);
  });

  it("refuses a vehicle with a passenger link when that pedestrian does not name the vehicle", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 28, 2);

    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), "it carries pedestrian 0, and their seat links are broken");
  });

  it("refuses a vehicle that a pedestrian names as its vehicle when the vehicle has no passenger link", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);

    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), "pedestrian 0 names it as its vehicle, and its seat links do not hold that pedestrian");
  });

  it("refuses a target tile whose first entity has a previous link or is not in use, but not the tile of the entity", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 2, 26302);
    const intoBrokenTile = { tileI: 3 * 256, tileJ: 2 * 256, tileK: 0 };

    assert.equal(checkMove(bytes, WEAPON_4, intoBrokenTile, MAP_SIZE), "the entity list of the target tile has broken links");
    assert.equal(checkMove(bytes, WEAPON_4, { tileI: 5 * 256, tileJ: 7 * 256, tileK: 0 }, MAP_SIZE), null);
  });

  it("accepts a move inside the tile of the entity when the first entity of that tile starts a second list", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(100, 100), 2);

    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), null);
  });

  it("refuses a target tile whose first entity is also the start of the list of a second tile", () => {
    const bytes = buildLevel();
    writeUint16(bytes, tableEntryAt(100, 100), 2);

    assert.equal(
      checkMove(bytes, WEAPON_4, { tileI: 3 * 256, tileJ: 2 * 256, tileK: 0 }, MAP_SIZE),
      "the entity list of the target tile has broken links"
    );
  });
});

describe("checkDelete", () => {
  it("accepts an entity with correct links that nothing names and that names nothing", () => {
    assert.equal(checkDelete(buildLevel(), VEHICLE_1), null);
  });

  it("refuses an entity that a link field, a scenario entry or an objective names", () => {
    const byWeapon = buildLevel();
    const byScenario = buildLevel();
    const byObjective = buildLevel();
    writeUint16(byWeapon, 71160 + 32, 2);
    writeUint16(byScenario, 97128 + 3 * 8 + 2, 2);
    writeUint16(byObjective, 113974 + 14 + 2, 2);

    assert.equal(checkDelete(byWeapon, PEDESTRIAN_0), "weapon 4 (owner) points to it");
    assert.equal(checkDelete(byScenario, PEDESTRIAN_0), "scenario 3 points to it");
    assert.equal(checkDelete(byObjective, PEDESTRIAN_0), "objective 1 points to it");
  });

  it("refuses an entity that names a different entity", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 58, 38386);

    assert.equal(checkDelete(bytes, PEDESTRIAN_0), "it points to weapon 4 (equipment)");
  });

  it("refuses an entity with a wrong list and an unused slot", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 2, 0);

    assert.equal(checkDelete(bytes, OBJECT_2), "the entity list of its tile has broken links");
    assert.equal(checkDelete(bytes, { kind: "object", index: 9 }), "the slot is not in use");
  });
});

describe("a sequence of moves and deletes", () => {
  it("adds no violation to a level that has some, and keeps the ones it has", () => {
    const bytes = buildLevel();
    placeList(bytes, 9, 9, [pedestrianAt(5), pedestrianAt(6)], [PED, PED]);
    writeUint16(bytes, pedestrianAt(5) + 2, 99);
    bytes[weaponAt(20) + 24] = WEAPON;
    const before = validateLevelLinks(bytes);

    const steps = [
      (level) => moveEntity(level, VEHICLE_1, { tileI: 5 * 256, tileJ: 7 * 256, tileK: 0 }),
      (level) => moveEntity(level, WEAPON_4, { tileI: 300, tileJ: 300, tileK: 300 }),
      (level) => deleteEntity(level, PEDESTRIAN_0),
      (level) => moveEntity(level, OBJECT_2, { tileI: 300, tileJ: 400, tileK: 0 }),
      (level) => deleteEntity(level, WEAPON_4),
      (level) => moveEntity(level, VEHICLE_1, { tileI: 3 * 256, tileJ: 2 * 256, tileK: 0 }),
    ];
    const after = validateLevelLinks(steps.reduce((level, step) => step(level), bytes));

    assert.deepEqual(before, [
      { type: "head-prev", offset: 33236 },
      { type: "unreachable", offset: 71736 },
    ]);
    assert.deepEqual(after, before);
  });
});

describe("cloneEntity", () => {
  const EMPTY_TILE = { tileI: 4 * 256 + 10, tileJ: 2 * 256 + 20, tileK: 256 };

  // Pedestrian 0 with a value in each field: 0xa0 + n in the bytes that the editor does not know
  const buildLevelWithFullPedestrian = () => {
    const bytes = buildLevel();

    for (let position = 10; position < 92; position++) {
      bytes[32776 + position] = 0xa0 + (position % 16);
    }

    bytes[32776 + 24] = PED;
    [22, 34, 42, 44].forEach((field) => writeUint16(bytes, 32776 + field, 26302));
    writeUint16(bytes, 32776 + 32, 0);
    writeUint16(bytes, 32776 + 36, 0);
    writeUint16(bytes, 32776 + 58, 38386);
    writeUint16(bytes, 32776 + 68, 38386);

    return bytes;
  };

  it("copies the slot to the lowest free slot of the kind and returns that slot", () => {
    const bytes = buildLevelWithFullPedestrian();

    const { bytes: cloned, ref } = cloneEntity(bytes, PEDESTRIAN_0, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual(ref, { kind: "pedestrian", index: 1 });
    assert.deepEqual([...cloned.slice(32868 + 10, 32868 + 22)], [...bytes.slice(32776 + 10, 32776 + 22)]);
    assert.equal(cloned[32868 + 24], 1);
    assert.deepEqual([...cloned.slice(32868 + 26, 32868 + 32)], [...bytes.slice(32776 + 26, 32776 + 32)]);
    assert.deepEqual([...cloned.slice(32868 + 70, 32868 + 88)], [...bytes.slice(32776 + 70, 32776 + 88)]);
    assert.deepEqual([...cloned.slice(32868 + 89, 32868 + 92)], [...bytes.slice(32776 + 89, 32776 + 92)]);
    assert.equal(cloned[32868 + 28], 0xac);
  });

  it("writes the position, and 0 to each field of the copy that names an entity or a script", () => {
    const bytes = buildLevelWithFullPedestrian();

    const { bytes: cloned } = cloneEntity(bytes, PEDESTRIAN_0, EMPTY_TILE, MAP_SIZE);
    const cleared = [22, 32, 34, 36, 38, 40, 42, 44, 46, 50, 58, 68].map((field) => readUint16(cloned, 32868 + field));

    assert.deepEqual(readCoordinates(cloned, 32868), [1034, 532, 256]);
    assert.deepEqual(cleared, new Array(12).fill(0));
    assert.deepEqual(findReferences(cloned, 32868), []);
  });

  it("keeps the copied value of the fields between the cleared ones, such as +48 and +52", () => {
    const bytes = buildLevelWithFullPedestrian();

    const { bytes: cloned } = cloneEntity(bytes, PEDESTRIAN_0, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual([...cloned.slice(32868 + 48, 32868 + 50)], [0xa0, 0xa1]);
    assert.deepEqual([...cloned.slice(32868 + 52, 32868 + 58)], [0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9]);
    assert.deepEqual([...cloned.slice(32868 + 60, 32868 + 68)], [0xac, 0xad, 0xae, 0xaf, 0xa0, 0xa1, 0xa2, 0xa3]);
  });

  it("makes the copy the only entity of an empty tile and changes nothing else", () => {
    const bytes = buildLevelWithFullPedestrian();

    const { bytes: cloned } = cloneEntity(bytes, PEDESTRIAN_0, EMPTY_TILE, MAP_SIZE);
    const outsideTheSlot = listChangedPositions(bytes, cloned).filter((position) => position < 32868 || position >= 32960);

    // table entry of tile (4, 2): 6 + (2 * 128 + 4) * 2 = 526, link of pedestrian 1 = 94
    assert.deepEqual(outsideTheSlot, [526]);
    assert.equal(readUint16(cloned, 526), 94);
    assert.deepEqual(readLinks(cloned, 32868), [0, 0]);
    assert.deepEqual(readTileList(cloned, 4, 2), [32868]);
    assert.deepEqual(validateLevelLinks(cloned), []);
  });

  it("puts the copy first in the list of a tile that has entities, also the tile of the source", () => {
    const bytes = buildLevel();

    const { bytes: cloned } = cloneEntity(bytes, OBJECT_2, { tileI: 3 * 256, tileJ: 2 * 256, tileK: 0 }, MAP_SIZE);

    // object 0 is at 59016, link 26242
    assert.equal(readUint16(cloned, tableEntryAt(3, 2)), 26242);
    assert.deepEqual(readLinks(cloned, 59016), [2, 0]);
    assert.deepEqual(readLinks(cloned, 32776), [23596, 26242]);
    assert.deepEqual(readTileList(cloned, 3, 2), [59016, 32776, 56370, 59076]);
    assert.deepEqual(validateLevelLinks(cloned), []);
  });

  it("does not change the bytes it receives", () => {
    const bytes = buildLevel();
    const copy = bytes.slice();

    cloneEntity(bytes, VEHICLE_1, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual(bytes, copy);
  });

  it("clears the links of a vehicle, an object and a weapon on the ground", () => {
    const bytes = buildLevel();
    [22, 32].forEach((field) => writeUint16(bytes, 56370 + field, 26302));
    writeUint16(bytes, 59076 + 22, 2);
    [22, 28, 30].forEach((field) => writeUint16(bytes, 71160 + field, 2));

    const vehicle = cloneEntity(bytes, VEHICLE_1, EMPTY_TILE, MAP_SIZE);
    const object = cloneEntity(bytes, OBJECT_2, EMPTY_TILE, MAP_SIZE);
    const weapon = cloneEntity(bytes, WEAPON_4, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual(vehicle.ref, { kind: "vehicle", index: 0 });
    assert.deepEqual([22, 28, 32].map((field) => readUint16(vehicle.bytes, 56328 + field)), [0, 0, 0]);
    assert.equal(readUint16(object.bytes, 59016 + 22), 0);
    assert.deepEqual(weapon.ref, { kind: "weapon", index: 0 });
    assert.deepEqual([22, 28, 30, 32].map((field) => readUint16(weapon.bytes, 71016 + field)), [0, 0, 0, 0]);
  });

  it("keeps the bytes 34 to 41 of a vehicle, which are script fields only in a pedestrian", () => {
    const bytes = buildLevel();
    bytes.fill(0xee, 56370 + 34, 56370 + 42);

    const { bytes: cloned } = cloneEntity(bytes, VEHICLE_1, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual([...cloned.slice(56328 + 34, 56328 + 42)], new Array(8).fill(0xee));
  });

  it("writes nothing after the slot of an object, which is shorter than the script fields of a pedestrian", () => {
    const bytes = buildLevel();
    bytes[objectAt(1) + 24] = OBJECT;
    bytes.fill(0xee, objectAt(1) + 4, objectAt(1) + 24);

    const { bytes: cloned, ref } = cloneEntity(bytes, OBJECT_2, EMPTY_TILE, MAP_SIZE);

    assert.deepEqual(ref, { kind: "object", index: 0 });
    assert.deepEqual([...cloned.slice(objectAt(1), objectAt(1) + 30)], [...bytes.slice(objectAt(1), objectAt(1) + 30)]);
  });

  it("gives back the bytes before the clone when the copy is deleted", () => {
    const bytes = buildLevelWithFullPedestrian();
    const inEmptyTile = cloneEntity(bytes, PEDESTRIAN_0, EMPTY_TILE, MAP_SIZE);
    const inUsedTile = cloneEntity(bytes, PEDESTRIAN_0, { tileI: 5 * 256, tileJ: 7 * 256, tileK: 0 }, MAP_SIZE);

    assert.deepEqual(deleteEntity(inEmptyTile.bytes, inEmptyTile.ref), bytes);
    assert.deepEqual(deleteEntity(inUsedTile.bytes, inUsedTile.ref), bytes);
  });

  it("rejects a clone that checkClone refuses", () => {
    assert.throws(() => cloneEntity(buildLevel(), VEHICLE_1, { tileI: 0, tileJ: 96 * 256, tileK: 0 }, MAP_SIZE), /outside/);
  });
});

describe("checkClone", () => {
  const target = { tileI: 4 * 256, tileJ: 2 * 256, tileK: 128 };

  it("accepts a source that other parts of the level name, because the copy starts with no link", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 97128 + 2, 23596);
    writeUint16(bytes, 113974 + 2, 23596);
    writeUint16(bytes, 71160 + 32, 0);

    assert.equal(checkClone(bytes, VEHICLE_1, target, MAP_SIZE), null);
  });

  it("refuses when each slot of the kind is in use, and names the limit", () => {
    const bytes = buildLevel();

    for (let slot = 0; slot < 64; slot++) {
      bytes[vehicleAt(slot) + 24] = VEHICLE;
    }

    assert.equal(checkClone(bytes, VEHICLE_1, target, MAP_SIZE), "no free vehicle slot: 64 of 64 in use");
    assert.equal(checkClone(bytes, OBJECT_2, target, MAP_SIZE), null);
  });

  it("refuses a position outside the map", () => {
    assert.equal(checkClone(buildLevel(), VEHICLE_1, { tileI: 0, tileJ: 96 * 256, tileK: 0 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkClone(buildLevel(), VEHICLE_1, { tileI: 300, tileJ: 300, tileK: 1537 }, MAP_SIZE), "the position is outside the map");
    assert.equal(checkClone(buildLevel(), VEHICLE_1, { tileI: 300, tileJ: 300, tileK: 1536 }, MAP_SIZE), null);
  });

  it("refuses an unused source and a source whose list has wrong links", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 2, 0);

    assert.equal(checkClone(bytes, { kind: "object", index: 9 }, target, MAP_SIZE), "the slot is not in use");
    assert.equal(checkClone(bytes, OBJECT_2, target, MAP_SIZE), "the entity list of its tile has broken links");
  });

  it("refuses a pedestrian inside a vehicle, a vehicle that carries a pedestrian and a carried weapon", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);
    writeUint16(bytes, 56370 + 28, 2);
    writeUint16(bytes, 71160 + 32, 2);

    assert.equal(checkClone(bytes, PEDESTRIAN_0, target, MAP_SIZE), "it is inside vehicle 1");
    assert.equal(checkClone(bytes, VEHICLE_1, target, MAP_SIZE), "it carries pedestrian 0");
    assert.equal(checkClone(bytes, WEAPON_4, target, MAP_SIZE), "it is a carried weapon");
  });

  it("refuses a target tile whose list is wrong, also when it is the tile of the source", () => {
    const brokenTarget = buildLevel();
    const sharedHead = buildLevel();
    writeUint16(brokenTarget, 71160 + 2, 2);
    writeUint16(sharedHead, tableEntryAt(100, 100), 2);

    assert.equal(
      checkClone(brokenTarget, VEHICLE_1, { tileI: 5 * 256, tileJ: 7 * 256, tileK: 0 }, MAP_SIZE),
      "the entity list of the target tile has broken links"
    );
    assert.equal(
      checkClone(sharedHead, VEHICLE_1, { tileI: 3 * 256, tileJ: 2 * 256, tileK: 0 }, MAP_SIZE),
      "the entity list of the target tile has broken links"
    );
  });
});

/*
  Tile (3, 2): weapon 6 (71232) -> weapon 4 (71160) -> pedestrian 0 (32776) -> object 2 (59076).
  The pedestrian carries the weapons 4 and 6, in that order. Each one is at the centre of the tile, at altitude 128.
*/
const buildArmedLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [weaponAt(6), weaponAt(4), pedestrianAt(0), objectAt(2)], [WEAPON, WEAPON, PED, OBJECT]);

  return armPedestrian(bytes, 32776, [71160, 71232]);
};

describe("moveEntity for a pedestrian that carries weapons", () => {
  it("writes the new coordinates to the pedestrian and to each weapon when they stay on the tile", () => {
    const bytes = buildArmedLevel();

    const moved = moveEntity(bytes, PEDESTRIAN_0, { tileI: 770, tileJ: 767, tileK: 256 });

    assert.deepEqual(
      listChangedPositions(bytes, moved),
      [32780, 32782, 32784, 32785, 71164, 71166, 71168, 71169, 71236, 71238, 71240, 71241]
    );
    [32776, 71160, 71232].forEach((offset) => assert.deepEqual(readCoordinates(moved, offset), [770, 767, 256]));
  });

  it("takes the weapons to the new tile: they are before their owner in its list, the last weapon first", () => {
    const bytes = buildArmedLevel();

    const moved = moveEntity(bytes, PEDESTRIAN_0, { tileI: 1664, tileJ: 384, tileK: 128 });

    assert.deepEqual(readTileList(moved, 6, 1), [71232, 71160, 32776]);
    assert.deepEqual(readTileList(moved, 3, 2), [59076]);
    [32776, 71160, 71232].forEach((offset) => assert.deepEqual(readCoordinates(moved, offset), [1664, 384, 128]));
    assert.deepEqual(validateLevelLinks(moved), []);
  });

  it("keeps the links of the inventory", () => {
    const bytes = buildArmedLevel();

    const moved = moveEntity(bytes, PEDESTRIAN_0, { tileI: 1664, tileJ: 384, tileK: 128 });

    assert.deepEqual([58].map((field) => readUint16(moved, 32776 + field)), [38386]);
    assert.deepEqual([28, 30, 32].map((field) => readUint16(moved, 71160 + field)), [38458, 2, 2]);
    assert.deepEqual([28, 30, 32].map((field) => readUint16(moved, 71232 + field)), [0, 38386, 2]);
  });

  it("gives the original bytes back when the pedestrian and its weapons return to the start of their list", () => {
    const bytes = buildArmedLevel();

    const away = moveEntity(bytes, PEDESTRIAN_0, { tileI: 1664, tileJ: 384, tileK: 128 });
    const back = moveEntity(away, PEDESTRIAN_0, { tileI: 896, tileJ: 640, tileK: 128 });

    assert.deepEqual(back, bytes);
  });
});

describe("checkMove for a pedestrian that carries weapons", () => {
  const AWAY = { tileI: 1664, tileJ: 384, tileK: 128 };

  it("accepts a pedestrian whose weapons are at its position", () => {
    assert.equal(checkMove(buildArmedLevel(), PEDESTRIAN_0, AWAY, MAP_SIZE), null);
  });

  it("refuses when a weapon is not at the position of the pedestrian", () => {
    const bytes = buildArmedLevel();
    writeUint16(bytes, 71232 + 4, 897);

    assert.equal(checkMove(bytes, PEDESTRIAN_0, AWAY, MAP_SIZE), "weapon 6 is not at its position");
  });

  it("refuses when the list of the weapons has broken links", () => {
    const bytes = buildArmedLevel();
    writeUint16(bytes, 71232 + 30, 2);

    assert.equal(checkMove(bytes, PEDESTRIAN_0, AWAY, MAP_SIZE), "the list of its weapons has broken links");
  });

  it("refuses when a weapon cannot leave the list of its tile", () => {
    const bytes = buildArmedLevel();
    writeUint16(bytes, tableEntryAt(9, 9), 38386);

    assert.equal(checkMove(bytes, PEDESTRIAN_0, AWAY, MAP_SIZE), "weapon 4: it is also in the entity list of another tile");
  });
});

describe("checkMove for a vehicle of a train", () => {
  // Vehicle 3 (56454) follows vehicle 2 (56412, link 23638) through its field at +32. Both are on tile (9, 9).
  const buildTrain = () => {
    const bytes = buildLevel();

    placeList(bytes, 9, 9, [vehicleAt(2), vehicleAt(3)], [VEHICLE, VEHICLE]);
    writeUint16(bytes, 56454 + 32, 23638);

    return bytes;
  };
  const target = { tileI: 20 * 256, tileJ: 20 * 256, tileK: 128 };

  it("refuses the car and the vehicle in front of it, and names the other vehicle", () => {
    const bytes = buildTrain();

    assert.equal(checkMove(bytes, { kind: "vehicle", index: 3 }, target, MAP_SIZE), "it is part of a train: it follows vehicle 2");
    assert.equal(checkMove(bytes, { kind: "vehicle", index: 2 }, target, MAP_SIZE), "it is part of a train: vehicle 3 follows it");
    assert.equal(checkMove(bytes, VEHICLE_1, target, MAP_SIZE), null);
  });

  it("does not count a link of a slot that is not in use", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56454 + 32, 23596);

    assert.equal(checkMove(bytes, VEHICLE_1, target, MAP_SIZE), null);
  });
});

describe("the border of the map", () => {
  const REASON = "the game moves an entity outside the columns 1 to 126 and the rows 1 to 94 to the other side of the map";
  const at = (column, row) => ({ tileI: column * 256 + 128, tileJ: row * 256 + 128, tileK: 128 });

  it("refuses a move to the columns 0 and 127 and to the rows 0 and 95", () => {
    const bytes = buildLevel();

    assert.deepEqual([at(0, 40), at(127, 40), at(40, 0), at(40, 95)].map((position) => checkMove(bytes, OBJECT_2, position, MAP_SIZE)), Array(4).fill(REASON));
  });

  it("accepts a move to the columns 1 and 126 and to the rows 1 and 94", () => {
    const bytes = buildLevel();

    assert.deepEqual([at(1, 1), at(126, 94), at(1, 94), at(126, 1)].map((position) => checkMove(bytes, OBJECT_2, position, MAP_SIZE)), Array(4).fill(null));
  });

  it("accepts a move inside the tile of an entity that is on the border already, and a move away from it", () => {
    const bytes = buildEmptyLevel();
    placeList(bytes, 0, 40, [objectAt(2)], [OBJECT]);

    assert.equal(checkMove(bytes, OBJECT_2, { tileI: 10, tileJ: 40 * 256 + 10, tileK: 128 }, MAP_SIZE), null);
    assert.equal(checkMove(bytes, OBJECT_2, at(1, 40), MAP_SIZE), null);
    assert.equal(checkMove(bytes, OBJECT_2, at(0, 41), MAP_SIZE), REASON);
  });

  it("refuses a clone on the border", () => {
    const bytes = buildLevel();

    assert.deepEqual([at(0, 40), at(127, 40), at(40, 0), at(40, 95)].map((position) => checkClone(bytes, OBJECT_2, position, MAP_SIZE)), Array(4).fill(REASON));
    assert.equal(checkClone(bytes, OBJECT_2, at(1, 1), MAP_SIZE), null);
  });
});

describe("the slot of a cloned pedestrian", () => {
  const target = { tileI: 20 * 256, tileJ: 20 * 256, tileK: 128 };
  const PEDESTRIAN_9 = { kind: "pedestrian", index: 9 };

  // Pedestrians in the slots 0, 1, 2 and 9. The slots 3 to 7 of the block of the human player are free.
  const buildCrowd = () => {
    const bytes = buildEmptyLevel();

    placeList(bytes, 3, 2, [0, 1, 2, 9].map(pedestrianAt), [PED, PED, PED, PED]);

    return bytes;
  };

  it("is never one of the slots 0 to 7 when the source is in a later slot: the first free slot from 8", () => {
    const { ref } = cloneEntity(buildCrowd(), PEDESTRIAN_9, target, MAP_SIZE);

    assert.deepEqual(ref, { kind: "pedestrian", index: 8 });
  });

  it("is never one of the slots 0 to 7 for a source in slot 8, the first slot after them", () => {
    const bytes = buildCrowd();
    placeList(bytes, 4, 4, [pedestrianAt(8)], [PED]);

    assert.deepEqual(cloneEntity(bytes, { kind: "pedestrian", index: 8 }, target, MAP_SIZE).ref, { kind: "pedestrian", index: 10 });
  });

  it("goes after the source when the slot 8 is in use", () => {
    const bytes = buildCrowd();
    placeList(bytes, 4, 4, [pedestrianAt(8)], [PED]);

    assert.deepEqual(cloneEntity(bytes, PEDESTRIAN_9, target, MAP_SIZE).ref, { kind: "pedestrian", index: 10 });
  });

  it("is the lowest free slot when the source is in the slots 0 to 7", () => {
    assert.deepEqual(cloneEntity(buildCrowd(), { kind: "pedestrian", index: 2 }, target, MAP_SIZE).ref, { kind: "pedestrian", index: 3 });
  });

  it("is the lowest free slot for a vehicle, an object and a weapon", () => {
    const bytes = buildEmptyLevel();
    placeList(bytes, 3, 2, [vehicleAt(9)], [VEHICLE]);

    assert.deepEqual(cloneEntity(bytes, { kind: "vehicle", index: 9 }, target, MAP_SIZE).ref, { kind: "vehicle", index: 0 });
  });

  it("refuses the clone when only slots of the block of the human player are free", () => {
    const bytes = buildCrowd();

    for (let slot = 8; slot < 256; slot++) {
      bytes[pedestrianAt(slot) + 24] = PED;
    }

    assert.equal(
      checkClone(bytes, PEDESTRIAN_9, target, MAP_SIZE),
      "no free pedestrian slot after the slots 0 to 7 of the human player: 251 of 256 in use"
    );
    assert.equal(checkClone(bytes, { kind: "pedestrian", index: 2 }, target, MAP_SIZE), null);
  });
});

describe("moveEntity of a vehicle that carries pedestrians", () => {
  const P10 = { kind: "pedestrian", index: 10 };
  const P11 = { kind: "pedestrian", index: 11 };
  const P12 = { kind: "pedestrian", index: 12 };

  // Vehicle 1 on tile (6, 4) with pedestrian 10 as its driver and the pedestrians 11 and 12 as its passengers
  const buildCarried = (bytes = buildSeatLevel()) => [P10, P11, P12].reduce((level, ref) => enterVehicle(level, ref, VEHICLE_1), bytes);

  const readPlace = (bytes, offset) => [4, 6, 8].map((field) => readUint16(bytes, offset + field));
  const otherTile = { tileI: 2100, tileJ: 2300, tileK: 256 };

  it("takes the driver and each passenger to the new position, altitude included", () => {
    const moved = moveEntity(buildCarried(), VEHICLE_1, otherTile);

    assert.deepEqual([56370, 33696, 33788, 33880].map((offset) => readPlace(moved, offset)), [
      [2100, 2300, 256],
      [2100, 2300, 256],
      [2100, 2300, 256],
      [2100, 2300, 256],
    ]);
  });

  it("puts the vehicle and its occupants into the list of the new tile and empties the old one, with no broken link", () => {
    const moved = moveEntity(buildCarried(), VEHICLE_1, otherTile);

    assert.deepEqual(readTileList(moved, 6, 4), []);
    assert.deepEqual(readTileList(moved, 8, 8), [33880, 33788, 33696, 56370]);
    assert.deepEqual(validateLevelLinks(moved), []);
  });

  it("writes the new x and y of the vehicle to +52 and +54 of each passenger, and keeps those of the driver", () => {
    const moved = moveEntity(buildCarried(), VEHICLE_1, otherTile);

    assert.deepEqual([33788, 33880].map((offset) => [readUint16(moved, offset + 52), readUint16(moved, offset + 54)]), [[2100, 2300], [2100, 2300]]);
    assert.deepEqual([readUint16(moved, 33696 + 52), readUint16(moved, 33696 + 54)], [1664, 1152]);
  });

  it("writes only the coordinates and the fields at +52 and +54 when the vehicle stays on its tile", () => {
    const bytes = enterVehicle(enterVehicle(buildSeatLevel(), P10, VEHICLE_1), P11, VEHICLE_1);
    const moved = moveEntity(bytes, VEHICLE_1, { tileI: 1670, tileJ: 1160, tileK: 128 });

    assert.deepEqual(listChangedPositions(bytes, moved), [33700, 33702, 33792, 33794, 33840, 33842, 56374, 56376]);
  });

  it("takes the weapons of an occupant with it", () => {
    const bytes = buildCarried(armSeatPedestrian(buildSeatLevel(), 11, 7));
    const moved = moveEntity(bytes, VEHICLE_1, otherTile);

    assert.deepEqual(readPlace(moved, 71016 + 7 * 36), [2100, 2300, 256]);
    assert.deepEqual(readTileList(moved, 8, 8), [33880, 71016 + 7 * 36, 33788, 33696, 56370]);
    assert.deepEqual(validateLevelLinks(moved), []);
  });

  it("restores each byte when the vehicle moves away and back", () => {
    const bytes = buildCarried(armSeatPedestrian(buildSeatLevel(), 11, 7));
    const home = { tileI: 1664, tileJ: 1152, tileK: 128 };

    assert.deepEqual(moveEntity(moveEntity(bytes, VEHICLE_1, otherTile), VEHICLE_1, home), bytes);
  });

  it("still refuses to move a driver or a passenger alone, and names the vehicle of a passenger", () => {
    const bytes = buildCarried();

    assert.equal(checkMove(bytes, P10, otherTile, MAP_SIZE), "it is inside vehicle 1");
    assert.equal(checkMove(bytes, P12, otherTile, MAP_SIZE), "it is inside vehicle 1");
  });

  it("refuses a vehicle with an occupant that is not at its x and y, or that cannot leave the list of its tile with its weapons", () => {
    const away = buildCarried();
    writeUint16(away, 33788 + 4, 1700);
    const broken = buildCarried();
    writeUint16(broken, tableEntryAt(100, 100), 1106);
    const armed = buildCarried(armSeatPedestrian(buildSeatLevel(), 11, 7));
    writeUint16(armed, 71016 + 7 * 36 + 8, 0);

    assert.equal(checkMove(away, VEHICLE_1, otherTile, MAP_SIZE), "pedestrian 11 inside it is not at its position");
    assert.equal(checkMove(broken, VEHICLE_1, otherTile, MAP_SIZE), "pedestrian 12 inside it: it is also in the entity list of another tile");
    assert.equal(checkMove(armed, VEHICLE_1, otherTile, MAP_SIZE), "pedestrian 11 inside it: weapon 7 is not at its position");
  });

  it("refuses a vehicle whose chain of occupants is broken", () => {
    const bytes = buildCarried();
    writeUint16(bytes, 33788 + 36, 0);

    assert.equal(checkMove(bytes, VEHICLE_1, otherTile, MAP_SIZE), "it carries pedestrian 10, and their seat links are broken");
  });
});

describe("deleteEntity of a pedestrian with a script", () => {
  // Pedestrian 20 on tile 5, 6 with the script 3 -> 9: a walk step and a walk around step
  const buildScripted = () => {
    const bytes = placeList(buildEmptyLevel(), 5, 6, [pedestrianAt(20)], [1]);

    writeScriptStep(bytes, 3, { next: 72, x: 10, z: 12, level: 2, type: 1 });
    writeScriptStep(bytes, 9, { type: 9 });
    writeUint16(bytes, pedestrianAt(20) + 40, 24);
    writeUint16(bytes, pedestrianAt(20) + 38, 24);

    return bytes;
  };

  it("frees the entries of the script, so that no chain with no pedestrian stays in the file", () => {
    const bytes = buildScripted();
    const deleted = deleteEntity(bytes, { kind: "pedestrian", index: 20 });

    assert.deepEqual([...deleted.subarray(97128 + 24, 97128 + 32)], [0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual([...deleted.subarray(97128 + 72, 97128 + 80)], [0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual([...deleted.subarray(pedestrianAt(20), pedestrianAt(20) + 92)], new Array(92).fill(0));
    assert.deepEqual(listChangedPositions(bytes, deleted).filter((position) => position >= 97128), [97128 + 24, 97128 + 28, 97128 + 29, 97128 + 30, 97128 + 31, 97128 + 79]);
  });

  it("refuses when the chain of the script does not end, and names the reason", () => {
    const bytes = buildScripted();

    writeUint16(bytes, 97128 + 72, 24);

    assert.match(checkDelete(bytes, { kind: "pedestrian", index: 20 }), /script/);
    assert.throws(() => deleteEntity(bytes, { kind: "pedestrian", index: 20 }), /Cannot delete pedestrian 20/);
  });
});

describe("the status of a cloned pedestrian", () => {
  const TARGET = { tileI: 4 * 256 + 10, tileJ: 2 * 256 + 20, tileK: 256 };

  // Pedestrian 0 with the status, the next status and byte 11. hasScript gives it the script entry 7.
  const buildSource = ({ status, nextStatus = status, flags11 = 0, hasScript = true }) => {
    const bytes = buildLevel();

    bytes[32776 + 25] = status;
    bytes[32776 + 88] = nextStatus;
    bytes[32776 + 11] = flags11;

    if (hasScript) {
      writeUint16(bytes, 32776 + 38, 56);
      writeUint16(bytes, 32776 + 40, 56);
      writeScriptStep(bytes, 7, { x: 6, z: 4, level: 1, type: 1 });
    }

    return bytes;
  };

  // [status, next status, byte 11] of the clone, which goes to the slot 1 at 32868
  const cloneStatus = (source) => {
    const { bytes } = cloneEntity(buildSource(source), PEDESTRIAN_0, TARGET, MAP_SIZE);

    return [bytes[32868 + 25], bytes[32868 + 88], bytes[32868 + 11]];
  };

  it("is 0 for a source with a script: the clone has no script, so it stands", () => {
    [40, 3, 1, 13, 5, 8, 14, 29].forEach((status) => assert.deepEqual(cloneStatus({ status }), [0, 0, 0], `status ${status}`));
  });

  it("is 29 for a source with a script and the bit 16 of byte 11: the clone walks around", () => {
    assert.deepEqual(cloneStatus({ status: 40, nextStatus: 1, flags11: 16 }), [29, 29, 16]);
  });

  it("is the default status for a source that has a status of a script and no script", () => {
    assert.deepEqual(cloneStatus({ status: 3, nextStatus: 1, hasScript: false }), [0, 0, 0]);
  });

  it("stays for a source with no script and one of the statuses that such a pedestrian has in the game files", () => {
    [0, 14, 15, 26, 29, 36, 41].forEach((status) =>
      assert.deepEqual(cloneStatus({ status, nextStatus: 29, flags11: 16, hasScript: false }), [status, 29, 16], `status ${status}`)
    );
  });

  it("stays 26 for a dead body, also when it has a script", () => {
    assert.deepEqual(cloneStatus({ status: 26, nextStatus: 1, flags11: 17 }), [26, 1, 17]);
  });
});

describe("a slot that the level file does not have", () => {
  const TARGET = { tileI: 1034, tileJ: 532, tileK: 256 };
  const REASON = "it is not a slot of the level file";
  const BAD_REFS = [
    { kind: "pedestrian", index: 256 },
    { kind: "pedestrian", index: -1 },
    { kind: "pedestrian", index: 0.5 },
    { kind: "vehicle", index: 64 },
    { kind: "object", index: 400 },
    { kind: "weapon", index: 512 },
    { kind: "tree", index: 0 },
    { kind: "pedestrian" },
    null,
  ];

  // The offset after the last pedestrian, 56328, is the start of vehicle 0
  const buildFullLevel = () => {
    const bytes = buildLevel();

    placeList(bytes, 20, 20, [vehicleAt(0)], [VEHICLE]);

    return bytes;
  };

  it("cannot move, be deleted or be cloned", () => {
    BAD_REFS.forEach((ref) => {
      const label = JSON.stringify(ref);

      assert.equal(checkMove(buildFullLevel(), ref, TARGET, MAP_SIZE), REASON, label);
      assert.equal(checkDelete(buildFullLevel(), ref), REASON, label);
      assert.equal(checkClone(buildFullLevel(), ref, TARGET, MAP_SIZE), REASON, label);
    });
  });

  it("makes each edit throw and changes no byte", () => {
    const bytes = buildFullLevel();
    const copy = bytes.slice();

    BAD_REFS.forEach((ref) => {
      assert.throws(() => moveEntity(bytes, ref, TARGET), /not a slot of the level file/);
      assert.throws(() => deleteEntity(bytes, ref), /not a slot of the level file/);
      assert.throws(() => cloneEntity(bytes, ref, TARGET, MAP_SIZE), /not a slot of the level file/);
    });
    assert.deepEqual(bytes, copy);
  });
});

describe("a move of a weapon", () => {
  const TARGET = { tileI: 1034, tileJ: 532, tileK: 256 };

  it("is refused when a pedestrian carries it, and accepted when it is on the ground", () => {
    const carried = armPedestrian(buildLevel(), pedestrianAt(0), [weaponAt(4)]);

    assert.equal(checkMove(carried, WEAPON_4, TARGET, MAP_SIZE), "it is a carried weapon");
    assert.throws(() => moveEntity(carried, WEAPON_4, TARGET), /it is a carried weapon/);
    assert.equal(checkMove(buildLevel(), WEAPON_4, TARGET, MAP_SIZE), null);
  });
});

describe("the slot of a clone and the links to empty slots", () => {
  const TARGET = { tileI: 1034, tileJ: 532, tileK: 256 };

  it("is not an empty slot that a script step names, so the clone can be deleted again", () => {
    const bytes = buildLevel();
    // Vehicle 0 is at 56328, link 23554
    writeScriptStep(bytes, 79, { link: 23554, type: 2 });
    const { bytes: cloned, ref } = cloneEntity(bytes, VEHICLE_1, TARGET, MAP_SIZE);

    assert.deepEqual(ref, { kind: "vehicle", index: 2 });
    assert.deepEqual(deleteEntity(cloned, ref), bytes);
  });
});

describe("a delete and the numbers of the script steps that are not links", () => {
  it("does not take the count 94 of a wait step for a link to pedestrian 1", () => {
    const bytes = placeList(buildLevel(), 9, 9, [pedestrianAt(1)], [PED]);
    writeScriptStep(bytes, 1, { link: 94, type: 5 });

    assert.equal(checkDelete(bytes, { kind: "pedestrian", index: 1 }), null);
  });

  it("does not take the number of a step whose type names no entity for a link", () => {
    [1, 3, 7, 8, 9, 10, 11].forEach((type) => {
      const bytes = placeList(buildLevel(), 9, 9, [pedestrianAt(1)], [PED]);
      writeScriptStep(bytes, 1, { link: 94, type });

      assert.equal(checkDelete(bytes, { kind: "pedestrian", index: 1 }), null, `type ${type}`);
    });
  });

  it("still takes the link of the types 2, 4 and 6, and of an entry with a type that the game code does not handle", () => {
    [2, 4, 6, 0, 16].forEach((type) => {
      const bytes = placeList(buildLevel(), 9, 9, [pedestrianAt(1)], [PED]);
      writeScriptStep(bytes, 1, { link: 94, type });

      assert.equal(checkDelete(bytes, { kind: "pedestrian", index: 1 }), "scenario 1 points to it", `type ${type}`);
    });
  });
});
