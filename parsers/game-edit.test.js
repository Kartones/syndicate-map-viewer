import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { checkDelete, checkMove, deleteEntity, moveEntity } from "./game-edit.js";
import { readEntityList, validateLevelLinks } from "./game-links.js";
import {
  buildEmptyLevel,
  listChangedPositions,
  objectAt,
  pedestrianAt,
  placeList,
  readUint16,
  tableEntryAt,
  vehicleAt,
  weaponAt,
  writeUint16,
} from "./game-test-support.js";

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
    const moved = moveEntity(buildLevel(), PEDESTRIAN_0, { tileI: 0, tileJ: 0, tileK: 128 });

    assert.equal(readUint16(moved, tableEntryAt(3, 2)), 23596);
    assert.deepEqual(readLinks(moved, 56370), [26302, 0]);
    assert.deepEqual(readLinks(moved, 59076), [0, 23596]);
    assert.equal(readUint16(moved, tableEntryAt(0, 0)), 2);
    assert.deepEqual(readLinks(moved, 32776), [0, 0]);
  });

  it("takes a middle entity out of a list: its neighbours link to each other", () => {
    const moved = moveEntity(buildLevel(), VEHICLE_1, { tileI: 0, tileJ: 0, tileK: 128 });

    assert.equal(readUint16(moved, tableEntryAt(3, 2)), 2);
    assert.deepEqual(readLinks(moved, 32776), [26302, 0]);
    assert.deepEqual(readLinks(moved, 59076), [0, 2]);
  });

  it("takes the last entity out of a list: the one before it has no next link", () => {
    const moved = moveEntity(buildLevel(), OBJECT_2, { tileI: 0, tileJ: 0, tileK: 128 });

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
    assert.deepEqual(readEntityList(moved, 3, 2), [71160, 32776, 56370, 59076]);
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

    assert.deepEqual(readEntityList(back, 3, 2), [59076, 32776, 56370]);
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
    assert.deepEqual(readEntityList(deleted, 3, 2), [32776, 59076]);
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
    assert.equal(checkMove(buildLevel(), VEHICLE_1, { tileI: 127 * 256 + 255, tileJ: 95 * 256 + 255, tileK: 11 * 128 + 127 }, MAP_SIZE), null);
  });

  it("refuses a position outside the columns, the rows or the levels of the map", () => {
    const outside = [
      { tileI: 128 * 256, tileJ: 0, tileK: 0 },
      { tileI: 0, tileJ: 96 * 256, tileK: 0 },
      { tileI: 0, tileJ: 0, tileK: 12 * 128 },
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
    assert.equal(checkMove(fromEntity, PEDESTRIAN_0, sameTile, MAP_SIZE), null);
  });

  it("refuses a pedestrian that is inside a vehicle and a vehicle that carries a pedestrian", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);
    writeUint16(bytes, 56370 + 28, 2);

    assert.equal(checkMove(bytes, PEDESTRIAN_0, sameTile, MAP_SIZE), "it is inside vehicle 1");
    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), "it carries pedestrian 0");
  });

  it("refuses a vehicle with a passenger link, also when that pedestrian does not name the vehicle", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 56370 + 28, 2);

    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), "it carries pedestrian 0");
  });

  it("refuses a vehicle that a pedestrian names as its vehicle, also when the vehicle has no passenger link", () => {
    const bytes = buildLevel();
    writeUint16(bytes, 32776 + 36, 23596);

    assert.equal(checkMove(bytes, VEHICLE_1, sameTile, MAP_SIZE), "it carries pedestrian 0");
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
      (level) => moveEntity(level, WEAPON_4, { tileI: 100, tileJ: 100, tileK: 300 }),
      (level) => deleteEntity(level, PEDESTRIAN_0),
      (level) => moveEntity(level, OBJECT_2, { tileI: 100, tileJ: 200, tileK: 0 }),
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
