import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readAnimation, readLevels } from "../test-support/game-files.js";
import { readTileList } from "../test-support/game-level.js";
import { checkMove, moveEntity } from "./game-edit.js";
import { checkEntityField, setEntityField } from "./game-fields.js";
import { validateLevelLinks } from "./game-links.js";
import {
  checkEnterVehicle,
  checkLeaveVehicle,
  checkOccupantFindings,
  enterVehicle,
  leaveVehicle,
  readOccupants,
  readSeat,
} from "./game-occupants.js";

/*
  The pedestrians inside a vehicle in the 60 level files: the measurements that parsers/game-occupants.js follows,
  and each edit with its inverse on the real data. The offsets are literals on purpose.
*/
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };
const PEDESTRIANS = 32776;
const VEHICLES = 56328;
const WEAPONS = 71016;
const LINK_BASE = 32774;
const TILE = 256;
const NEIGHBOURS = [[TILE, 0], [0, TILE], [-TILE, 0], [0, -TILE]];
const DEFAULT_STATUSES = [0, 1, 29];

// The round trip of a driver runs for each fourth pedestrian in use of a file, to keep the test short
const SAMPLE_STEP = 4;

const skip = listGameFiles().length !== GAME_FILE_COUNT && "the 60 GAMExx.DAT files are not all in the data folder";
const levels = skip ? [] : readLevels();

const u16 = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8);
const link = (bytes, offset) => (u16(bytes, offset) === 0 ? 0 : u16(bytes, offset) + LINK_BASE);
const pedestrianAt = (slot) => PEDESTRIANS + slot * 92;
const vehicleAt = (slot) => VEHICLES + slot * 42;
const isVehicle = (offset) => offset >= VEHICLES && offset < VEHICLES + 64 * 42;
const ped = (index) => ({ kind: "pedestrian", index });
const veh = (index) => ({ kind: "vehicle", index });
const range = (count) => Array.from({ length: count }, (_, index) => index);
const usedPedestrians = (bytes) => range(256).filter((slot) => bytes[pedestrianAt(slot) + 24] !== 0);
const usedVehicles = (bytes) => range(64).filter((slot) => bytes[vehicleAt(slot) + 24] !== 0);
const readPlace = (bytes, offset) => ({ tileI: u16(bytes, offset + 4), tileJ: u16(bytes, offset + 6), tileK: u16(bytes, offset + 8) });

const tally = (values) => {
  const counts = {};

  values.forEach((value) => { counts[value] = (counts[value] ?? 0) + 1; });

  return counts;
};

// A driver is a pedestrian with byte 10 = 5, and a passenger is one with the status 8
const listDrivers = (bytes) => usedPedestrians(bytes).map(pedestrianAt).filter((offset) => bytes[offset + 10] === 5);
const listPassengers = (bytes) => usedPedestrians(bytes).map(pedestrianAt).filter((offset) => bytes[offset + 25] === 8);

const vehicleOfPassenger = (bytes, offset) => {
  let current = link(bytes, offset + 36);

  while (!isVehicle(current)) {
    current = link(bytes, current + 36);
  }

  return current;
};

const all = (readOffsets, readVehicle) =>
  levels.flatMap(({ bytes }) => readOffsets(bytes).map((offset) => ({ bytes, offset, vehicle: readVehicle(bytes, offset) })));

const drivers = all(listDrivers, (bytes, offset) => link(bytes, offset + 36));
const passengers = all(listPassengers, vehicleOfPassenger);

const describeViolations = (bytes) => validateLevelLinks(bytes).map(({ type, offset }) => `${type} ${offset}`);

const assertNoNewViolation = (bytes, before, label) =>
  assert.deepEqual(describeViolations(bytes).filter((violation) => !before.includes(violation)), [], label);

const weaponsOf = (bytes, offset) => {
  const weapons = [];
  let weapon = link(bytes, offset + 58);

  while (weapon !== 0) {
    weapons.push(weapon);
    weapon = link(bytes, weapon + 28);
  }

  return weapons;
};

const listOfTile = (bytes, offset) => readTileList(bytes, u16(bytes, offset + 4) >> 8, u16(bytes, offset + 6) >> 8);

describe("the 112 drivers of the 60 level files", { skip }, () => {
  it("are 112, each with byte 10 = 5, +36 = its vehicle, the vehicle +28 = the driver, and +85 = byte 40 of the vehicle", () => {
    assert.equal(drivers.length, 112);
    assert.ok(drivers.every(({ bytes, offset, vehicle }) => isVehicle(vehicle) && link(bytes, vehicle + 28) === offset));
    assert.ok(drivers.every(({ bytes, offset, vehicle }) => bytes[offset + 85] === bytes[vehicle + 40] && bytes[offset + 86] === 32));
  });

  it("have a script, byte 11 = 0, and the status and the next status of a step of it", () => {
    assert.ok(drivers.every(({ bytes, offset }) => u16(bytes, offset + 40) !== 0 && bytes[offset + 11] === 0));
    assert.deepEqual(tally(drivers.map(({ bytes, offset }) => bytes[offset + 25])), { 3: 102, 5: 4, 13: 2, 40: 4 });
    assert.deepEqual(tally(drivers.map(({ bytes, offset }) => bytes[offset + 88])), { 1: 4, 3: 100, 5: 4, 40: 4 });
  });

  it("name their vehicle at +44 in 103 cases, and have no target position at +46, +48 and +50", () => {
    assert.equal(drivers.filter(({ bytes, offset, vehicle }) => link(bytes, offset + 44) === vehicle).length, 103);
    assert.ok(drivers.every(({ bytes, offset }) => [46, 48, 50].some((field) => u16(bytes, offset + field) !== 0)));
  });

  it("have the x and the y of the vehicle, and its altitude but for 2 drivers of a train head, which are 128 higher", () => {
    assert.ok(drivers.every(({ bytes, offset, vehicle }) => [4, 6].every((field) => u16(bytes, offset + field) === u16(bytes, vehicle + field))));
    assert.deepEqual(tally(drivers.map(({ bytes, offset, vehicle }) => u16(bytes, offset + 8) - u16(bytes, vehicle + 8))), { 0: 110, 128: 2 });
    assert.deepEqual(
      drivers.filter(({ bytes, offset, vehicle }) => u16(bytes, offset + 8) !== u16(bytes, vehicle + 8)).map(({ bytes, vehicle }) => bytes[vehicle + 25]),
      [5, 5]
    );
  });

  it("hold the x and the y of the vehicle at +52 and +54 in only 5 cases: the game writes them when the driver gets in", () => {
    const isCurrent = ({ bytes, offset, vehicle }) => u16(bytes, offset + 52) === u16(bytes, vehicle + 4) && u16(bytes, offset + 54) === u16(bytes, vehicle + 6);

    assert.equal(drivers.filter(isCurrent).length, 5);
    assert.ok(drivers.every(({ bytes, offset }) => u16(bytes, offset + 52) !== 0 || u16(bytes, offset + 54) !== 0));
  });

  it("are in the list of the tile of the vehicle, after the vehicle", () => {
    const places = drivers.map(({ bytes, offset, vehicle }) => listOfTile(bytes, offset).indexOf(offset) - listOfTile(bytes, offset).indexOf(vehicle));

    assert.ok(drivers.every(({ bytes, offset, vehicle }) => listOfTile(bytes, offset).includes(vehicle)));
    assert.deepEqual(tally(places), { 1: 109, 3: 1, 8: 2 });
  });

  it("carry 18 weapons, each at the position of its owner and in the list of that tile", () => {
    const weapons = drivers.flatMap(({ bytes, offset }) => weaponsOf(bytes, offset).map((weapon) => ({ bytes, offset, weapon })));

    assert.equal(weapons.length, 18);
    assert.ok(weapons.every(({ bytes, offset, weapon }) => [4, 6, 8].every((field) => u16(bytes, weapon + field) === u16(bytes, offset + field))));
    assert.ok(weapons.every(({ bytes, offset, weapon }) => listOfTile(bytes, offset).includes(weapon) && bytes[weapon + 10] === 5));
  });

  it("have a direction with no relation to the direction of the vehicle: equal for 1 driver", () => {
    assert.equal(drivers.filter(({ bytes, offset, vehicle }) => u16(bytes, offset + 26) === u16(bytes, vehicle + 26)).length, 1);
  });

  it("drive these vehicle subtypes, are in no slot of the human player and are not agents", () => {
    assert.deepEqual(tally(drivers.map(({ bytes, vehicle }) => bytes[vehicle + 25])), { 1: 5, 5: 5, 13: 65, 17: 6, 36: 25, 40: 6 });
    assert.deepEqual(tally(drivers.map(({ bytes, offset }) => bytes[offset + 28])), { 1: 86, 4: 22, 8: 4 });
    assert.ok(drivers.every(({ offset }) => offset >= pedestrianAt(8)));
  });
});

describe("the 20 passengers of the 60 level files", { skip }, () => {
  it("are 20, each with the status 8, byte 10 = 13, +88 = 6, byte 11 = 0, +84 = 0 and +85 = 32", () => {
    assert.equal(passengers.length, 20);
    assert.ok(passengers.every(({ bytes, offset }) => bytes[offset + 10] === 13 && bytes[offset + 88] === 6 && bytes[offset + 11] === 0));
    assert.ok(passengers.every(({ bytes, offset }) => bytes[offset + 84] === 0 && bytes[offset + 85] === 32));
  });

  it("name the pedestrian before them at +36, and that pedestrian names them at +34", () => {
    assert.ok(passengers.every(({ bytes, offset }) => link(bytes, link(bytes, offset + 36) + 34) === offset));
    assert.equal(passengers.filter(({ bytes, offset }) => u16(bytes, offset + 34) === 0).length, 3);
  });

  it("are in 3 large armored vehicles (subtype 1), behind a driver with the status 40: no train car holds a pedestrian", () => {
    const vehicles = [...new Set(passengers.map(({ bytes, vehicle }) => `${levels.find((level) => level.bytes === bytes).name} ${(vehicle - VEHICLES) / 42}`))];

    assert.deepEqual(vehicles, ["GAME16.DAT 2", "GAME23.DAT 4", "GAME31.DAT 3"]);
    assert.ok(passengers.every(({ bytes, vehicle }) => bytes[vehicle + 25] === 1 && bytes[link(bytes, vehicle + 28) + 25] === 40));
    assert.ok(levels.every(({ bytes }) => usedVehicles(bytes).every((slot) => link(bytes, vehicleAt(slot) + 28) === 0 || bytes[link(bytes, vehicleAt(slot) + 28) + 10] === 5)));
  });

  it("have the position of the vehicle, its x and y at +52 and +54, and the vehicle as the target at +44", () => {
    assert.ok(passengers.every(({ bytes, offset, vehicle }) => [4, 6, 8].every((field) => u16(bytes, offset + field) === u16(bytes, vehicle + field))));
    assert.ok(passengers.every(({ bytes, offset, vehicle }) => u16(bytes, offset + 52) === u16(bytes, vehicle + 4) && u16(bytes, offset + 54) === u16(bytes, vehicle + 6)));
    assert.ok(passengers.every(({ bytes, offset, vehicle }) => link(bytes, offset + 44) === vehicle));
  });

  it("have a script at its first step, carry one weapon each at their position, and are guards in the slots 8 and up", () => {
    assert.ok(passengers.every(({ bytes, offset }) => u16(bytes, offset + 40) !== 0 && u16(bytes, offset + 38) === u16(bytes, offset + 40)));
    assert.ok(passengers.every(({ bytes, offset }) => weaponsOf(bytes, offset).length === 1));
    assert.ok(passengers.every(({ bytes, offset }) => [4, 6, 8].every((field) => u16(bytes, weaponsOf(bytes, offset)[0] + field) === u16(bytes, offset + field))));
    assert.ok(passengers.every(({ bytes, offset }) => bytes[offset + 28] === 8 && offset >= pedestrianAt(8)));
  });

  it("have a direction with no relation to the direction of the vehicle: equal for 1 passenger", () => {
    assert.equal(passengers.filter(({ bytes, offset, vehicle }) => u16(bytes, offset + 26) === u16(bytes, vehicle + 26)).length, 1);
  });
});

describe("the pedestrians on the map of the 60 level files", { skip }, () => {
  const onMap = levels.flatMap(({ bytes }) => usedPedestrians(bytes).map(pedestrianAt).filter((offset) => bytes[offset + 10] === 4).map((offset) => ({ bytes, offset })));
  const withStatus = (status) => onMap.filter(({ bytes, offset }) => bytes[offset + 25] === status);

  it("that stand (status 0) have +88 = 0, no script and byte 11 = 0 but for one", () => {
    assert.equal(withStatus(0).length, 2112);
    assert.ok(withStatus(0).every(({ bytes, offset }) => bytes[offset + 88] === 0 && u16(bytes, offset + 40) === 0));
    assert.equal(withStatus(0).filter(({ bytes, offset }) => bytes[offset + 11] === 0).length, 2111);
    assert.equal(withStatus(0).filter(({ bytes, offset }) => bytes[offset + 84] === 0).length, 2106);
    assert.equal(withStatus(0).filter(({ bytes, offset }) => u16(bytes, offset + 44) === 0).length, 2103);
  });

  it("that walk around (status 29) have byte 11 = 16, +88 = 29 but for 13, a current speed at +84 and no target at +44", () => {
    assert.equal(withStatus(29).length, 4705);
    assert.ok(withStatus(29).every(({ bytes, offset }) => bytes[offset + 11] === 16 && bytes[offset + 84] !== 0 && u16(bytes, offset + 44) === 0));
    assert.equal(withStatus(29).filter(({ bytes, offset }) => bytes[offset + 88] === 29).length, 4692);
  });

  it("that run their script (status 1) have a script, byte 11 = 0, no target at +44, and +88 = 1 for 51 and 0 for 15", () => {
    assert.equal(withStatus(1).length, 66);
    assert.ok(withStatus(1).every(({ bytes, offset }) => u16(bytes, offset + 40) !== 0 && bytes[offset + 11] === 0 && u16(bytes, offset + 44) === 0));
    assert.deepEqual(tally(withStatus(1).map(({ bytes, offset }) => bytes[offset + 88])), { 0: 15, 1: 51 });
  });

  it("have no link at +34 and +36, and the speed 32 at +85 and +86", () => {
    assert.ok(onMap.every(({ bytes, offset }) => u16(bytes, offset + 34) === 0 && u16(bytes, offset + 36) === 0));
    assert.ok(onMap.every(({ bytes, offset }) => bytes[offset + 85] === 32 && bytes[offset + 86] === 32));
  });
});

describe("readOccupants and readSeat on the 60 level files", { skip }, () => {
  it("find the 112 drivers and the 20 passengers, each chain sound", () => {
    const chains = levels.flatMap(({ bytes }) => usedVehicles(bytes).map((slot) => readOccupants(bytes, veh(slot))));

    assert.ok(chains.every(({ isSound }) => isSound));
    assert.equal(chains.filter(({ driver }) => driver !== null).length, 112);
    assert.deepEqual(tally(chains.map((chain) => chain.passengers.length)), { 0: 213, 6: 1, 7: 2 });
  });

  it("give a seat to exactly the 132 occupants", () => {
    const seats = levels.flatMap(({ bytes }) => usedPedestrians(bytes).map((slot) => readSeat(bytes, ped(slot))).filter((seat) => seat !== null));

    assert.ok(seats.every(({ isSound, vehicle }) => isSound && vehicle !== null));
    assert.deepEqual(tally(seats.map(({ role }) => role)), { driver: 112, passenger: 20 });
  });

  it("checkOccupantFindings finds nothing in the 60 files", () => {
    assert.deepEqual(levels.flatMap(({ name, bytes }) => checkOccupantFindings(bytes, bytes).map(({ category }) => `${name} ${category}`)), []);
  });
});

// The same bytes but for the order of the entities in the lists of the tiles: the table and the two list links of each slot are 0
const withoutListLinks = (bytes) => {
  const copy = bytes.slice();

  copy.fill(0, 6, 6 + 128 * 128 * 2);
  [[PEDESTRIANS, 256, 92], [VEHICLES, 64, 42], [59016, 400, 30], [WEAPONS, 512, 36]].forEach(([start, count, size]) =>
    range(count).forEach((slot) => copy.fill(0, start + slot * size, start + slot * size + 4))
  );

  return copy;
};

const isSameBytes = (a, b) => Buffer.compare(a, b) === 0;

const findFreePlace = (bytes, offset, check) => {
  const { tileI, tileJ, tileK } = readPlace(bytes, offset);

  return NEIGHBOURS.map(([i, j]) => ({ tileI: tileI + i, tileJ: tileJ + j, tileK })).find((position) => check(position) === null) ?? null;
};

describe("moving and turning the vehicles of the level files that carry pedestrians", { skip }, () => {
  const carriers = levels.flatMap(({ name, bytes }) =>
    usedVehicles(bytes).filter((slot) => u16(bytes, vehicleAt(slot) + 28) !== 0).map((slot) => ({ name, bytes, slot }))
  );

  it("moves 102 of the 112 vehicles one tile with their occupants and their weapons, with no new violation: the others are 5 trains and 5 vehicles of GAME06.DAT with an occupant in a second list", () => {
    const reasons = [];
    let moved = 0;

    carriers.forEach(({ name, bytes, slot }) => {
      const offset = vehicleAt(slot);
      const position = findFreePlace(bytes, offset, (place) => checkMove(bytes, veh(slot), place, MAP_SIZE));

      if (position === null) {
        reasons.push(`${name} vehicle ${slot}: ${checkMove(bytes, veh(slot), readPlace(bytes, offset), MAP_SIZE)}`);

        return;
      }

      const result = moveEntity(bytes, veh(slot), position);
      const { driver, passengers: behind } = readOccupants(result, veh(slot));
      const followers = [driver, ...behind].map(({ index }) => pedestrianAt(index));

      moved += 1;
      assertNoNewViolation(result, describeViolations(bytes), `${name} vehicle ${slot}`);
      assert.ok(followers.every((follower) => [4, 6, 8].every((field) => u16(result, follower + field) === u16(result, offset + field))), name);
      assert.ok(followers.flatMap((follower) => weaponsOf(result, follower).map((weapon) => [follower, weapon])).every(([follower, weapon]) =>
        [4, 6, 8].every((field) => u16(result, weapon + field) === u16(result, follower + field)) && listOfTile(result, offset).includes(weapon)
      ), name);
      assert.ok(followers.slice(1).every((follower) => u16(result, follower + 52) === position.tileI && u16(result, follower + 54) === position.tileJ), name);
      assert.deepEqual(checkOccupantFindings(result, bytes), [], name);

      const back = moveEntity(result, veh(slot), readPlace(bytes, offset));

      assert.ok(isSameBytes(withoutListLinks(back), withoutListLinks(bytes)), `${name} vehicle ${slot} back`);
      assertNoNewViolation(back, describeViolations(bytes), `${name} vehicle ${slot} back`);
    });

    assert.equal(moved, 102);
    assert.deepEqual(reasons, [
      "GAME03.DAT vehicle 1: it is part of a train: vehicle 2 follows it",
      "GAME06.DAT vehicle 1: it is part of a train: vehicle 2 follows it",
      "GAME06.DAT vehicle 10: pedestrian 116, the next entity of its tile, is also in the entity list of another tile",
      "GAME06.DAT vehicle 11: pedestrian 131, the next entity of its tile, is also in the entity list of another tile",
      "GAME06.DAT vehicle 14: pedestrian 146, the next entity of its tile, is also in the entity list of another tile",
      "GAME06.DAT vehicle 16: pedestrian 171 inside it: weapon 91: it is also in the entity list of another tile",
      "GAME06.DAT vehicle 18: pedestrian 159, the next entity of its tile, is also in the entity list of another tile",
      "GAME14.DAT vehicle 0: it is part of a train: vehicle 1 follows it",
      "GAME22.DAT vehicle 0: it is part of a train: vehicle 1 follows it",
      "GAME35.DAT vehicle 1: it is part of a train: vehicle 2 follows it",
    ]);
  });

  it("still refuses to move each of the 132 occupants alone: 128 because it is inside its vehicle, 4 of GAME06.DAT for a second list", () => {
    const reasons = [...drivers, ...passengers].map(({ bytes, offset, vehicle }) => {
      const slot = (offset - PEDESTRIANS) / 92;
      const reason = checkMove(bytes, ped(slot), readPlace(bytes, offset), MAP_SIZE);

      return reason === `it is inside vehicle ${(vehicle - VEHICLES) / 42}` ? "it is inside its vehicle" : reason;
    });

    assert.deepEqual(tally(reasons), { "it is inside its vehicle": 128, "it is also in the entity list of another tile": 4 });
  });

  it("turns each vehicle that is not a train and changes no byte of an occupant", () => {
    const animation = readAnimation();
    let turned = 0;

    carriers.forEach(({ name, bytes, slot }) => {
      const direction = (u16(bytes, vehicleAt(slot) + 26) + 64) & 255 & ~63;

      if (checkEntityField(bytes, veh(slot), "direction", direction, animation) !== null) {
        return;
      }

      const result = setEntityField(bytes, veh(slot), "direction", direction, animation);
      const changed = range(bytes.length).filter((position) => bytes[position] !== result[position]);

      turned += 1;
      assert.ok(changed.every((position) => position >= vehicleAt(slot) && position < vehicleAt(slot) + 42), name);
    });

    assert.equal(turned, 107);
  });
});

describe("putting pedestrians of the level files in a vehicle and taking them out", { skip }, () => {
  // The vehicles with no occupant that accept a pedestrian, and the pedestrians that can get in the first of them
  const listEmptyVehicles = (bytes) => usedVehicles(bytes).filter((slot) => u16(bytes, vehicleAt(slot) + 28) === 0);

  const findVehicle = (bytes, slots) =>
    listEmptyVehicles(bytes).find((vehicle) => slots.some((slot) => checkEnterVehicle(bytes, ped(slot), veh(vehicle)) === null)) ?? null;

  // A run with each pedestrian gave 2635 round trips in 27 files, 534 of them with each byte, and none that cannot return
  it("663 pedestrians of 27 files get in an empty vehicle as its driver and come back: the same bytes but for the list order and what the game code clears, 134 with each byte", () => {
    const totals = { files: 0, pedestrians: 0, identical: 0, cannotReturn: 0 };

    levels.forEach(({ name, bytes }) => {
      const slots = usedPedestrians(bytes);
      const vehicle = findVehicle(bytes, slots);

      if (vehicle === null) {
        return;
      }

      const before = describeViolations(bytes);
      const plain = withoutListLinks(bytes);

      totals.files += 1;
      slots.filter((slot, position) => position % SAMPLE_STEP === 0 && checkEnterVehicle(bytes, ped(slot), veh(vehicle)) === null).forEach((slot, order) => {
        const offset = pedestrianAt(slot);
        const inside = enterVehicle(bytes, ped(slot), veh(vehicle));

        // The old tile of some pedestrians has a list that the file already breaks: nothing can go there
        if (checkLeaveVehicle(inside, ped(slot), readPlace(bytes, offset), MAP_SIZE) !== null) {
          totals.cannotReturn += 1;

          return;
        }

        const back = leaveVehicle(inside, ped(slot), readPlace(bytes, offset));
        const expected = plain.slice();

        // What the edit cannot restore: the current speed, the hit flags, an old place of a vehicle and an old target
        expected[offset + 84] = 0;
        expected.fill(0, offset + 12, offset + 14);
        expected.fill(0, offset + 52, offset + 56);

        if (DEFAULT_STATUSES.includes(bytes[offset + 25])) {
          expected.fill(0, offset + 44, offset + 46);
        }

        totals.pedestrians += 1;
        totals.identical += isSameBytes(back, bytes) ? 1 : 0;
        assert.deepEqual(readSeat(inside, ped(slot)), { vehicle: veh(vehicle), role: "driver", isSound: true }, name);
        assert.ok(isSameBytes(withoutListLinks(back), expected), `${name} pedestrian ${slot}`);
        assert.deepEqual([...listOfTile(back, offset)].sort(), [...listOfTile(bytes, offset)].sort(), name);

        if (order % 5 === 0) {
          assertNoNewViolation(inside, before, `${name} pedestrian ${slot} in`);
          assertNoNewViolation(back, before, `${name} pedestrian ${slot} out`);
          assert.deepEqual(checkOccupantFindings(inside, bytes), [], name);
        }
      });
    });

    assert.deepEqual(totals, { files: 27, pedestrians: 663, identical: 134, cannotReturn: 0 });
  });

  it("a driver and two passengers get in one vehicle and leave in the reverse order: the level has its bytes again but for the list order and +84", () => {
    let files = 0;

    levels.forEach(({ name, bytes }) => {
      const standing = usedPedestrians(bytes).filter((slot) => [0, 29].includes(bytes[pedestrianAt(slot) + 25]));
      const vehicle = findVehicle(bytes, standing);
      const riders = vehicle === null ? [] : standing.filter((slot) => checkEnterVehicle(bytes, ped(slot), veh(vehicle)) === null).slice(0, 3);

      if (riders.length < 3) {
        return;
      }

      const before = describeViolations(bytes);
      const inside = riders.reduce((level, slot) => enterVehicle(level, ped(slot), veh(vehicle)), bytes);
      const out = riders.toReversed().reduce((level, slot) => leaveVehicle(level, ped(slot), readPlace(bytes, pedestrianAt(slot))), inside);
      const expected = withoutListLinks(bytes);

      riders.forEach((slot) => [12, 13, 44, 45, 52, 53, 54, 55, 84].forEach((field) => { expected[pedestrianAt(slot) + field] = 0; }));
      riders.slice(1).forEach((slot) => { expected[pedestrianAt(slot) + 88] = bytes[pedestrianAt(slot) + 25]; });

      files += 1;
      assert.deepEqual(readOccupants(inside, veh(vehicle)), { driver: ped(riders[0]), passengers: [ped(riders[1]), ped(riders[2])], isSound: true }, name);
      assertNoNewViolation(inside, before, `${name} in`);
      assert.deepEqual(checkOccupantFindings(inside, bytes), [], name);
      assert.equal(checkLeaveVehicle(inside, ped(riders[0]), readPlace(bytes, pedestrianAt(riders[0])), MAP_SIZE), `it is the driver of vehicle ${vehicle}, which has 2 passengers: take the passengers out first`);
      assertNoNewViolation(out, before, `${name} out`);
      assert.ok(isSameBytes(withoutListLinks(out), expected), name);
    });

    assert.equal(files, 26);
  });

  it("the last passenger of each of the 3 real chains leaves to a tile next to the vehicle and gets in again, with no new violation", () => {
    const chains = levels.flatMap(({ name, bytes }) =>
      usedVehicles(bytes).filter((slot) => readOccupants(bytes, veh(slot)).passengers.length > 0).map((slot) => ({ name, bytes, slot }))
    );

    chains.forEach(({ name, bytes, slot }) => {
      const last = readOccupants(bytes, veh(slot)).passengers.at(-1);
      const offset = pedestrianAt(last.index);
      const position = findFreePlace(bytes, offset, (place) => checkLeaveVehicle(bytes, last, place, MAP_SIZE));
      const out = leaveVehicle(bytes, last, position);
      const again = enterVehicle(out, last, veh(slot));

      assert.deepEqual([out[offset + 10], out[offset + 25], out[offset + 88], u16(out, offset + 36), u16(out, offset + 44)], [4, 1, 1, 0, 0], name);
      assert.equal(readOccupants(out, veh(slot)).passengers.length, readOccupants(bytes, veh(slot)).passengers.length - 1, name);
      assertNoNewViolation(out, describeViolations(bytes), `${name} out`);
      assertNoNewViolation(again, describeViolations(bytes), `${name} again`);
      assert.ok(isSameBytes(withoutListLinks(again), withoutListLinks(bytes)), name);
      assert.deepEqual(checkOccupantFindings(again, bytes), [], name);
    });

    assert.equal(chains.length, 3);
  });

  it("each real driver with no passenger that can leave gets out and in again: the same bytes but for the list order and +84, +52 and +54", () => {
    let left = 0;

    drivers.forEach(({ bytes, offset, vehicle }) => {
      const ref = ped((offset - PEDESTRIANS) / 92);
      const vehicleRef = veh((vehicle - VEHICLES) / 42);
      const position = findFreePlace(bytes, offset, (place) => checkLeaveVehicle(bytes, ref, place, MAP_SIZE));

      if (position === null || checkEnterVehicle(leaveVehicle(bytes, ref, position), ref, vehicleRef) !== null) {
        return;
      }

      const out = leaveVehicle(bytes, ref, position);
      const again = enterVehicle(out, ref, vehicleRef);
      const expected = withoutListLinks(bytes);

      expected[offset + 84] = 0;
      expected.set(bytes.subarray(vehicle + 4, vehicle + 8), offset + 52);
      expected.fill(0, offset + 12, offset + 14);

      left += 1;
      assert.equal(out[offset + 25], bytes[offset + 25]);
      assert.equal(out[offset + 85], 32);
      assertNoNewViolation(out, describeViolations(bytes), "out");
      assertNoNewViolation(again, describeViolations(bytes), "again");
      assert.ok(isSameBytes(withoutListLinks(again), expected));
    });

    assert.equal(left, 99);
  });
});
