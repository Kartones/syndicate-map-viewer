import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { validateLevelLinks } from "./game-links.js";
import {
  CHECK_SEAT_CHAIN,
  CHECK_SEAT_PLACE,
  CHECK_SEAT_STATE,
  ROLE_DRIVER,
  ROLE_PASSENGER,
  checkEnterVehicle,
  checkLeaveVehicle,
  checkOccupantFindings,
  enterVehicle,
  leaveVehicle,
  listSeatWarnings,
  readOccupants,
  readSeat,
} from "./game-occupants.js";
import { listChangedPositions, placeList, readUint16, vehicleAt, writeUint16 } from "../test-support/game-level.js";
import { armSeatPedestrian, buildSeatLevel, giveScriptStart, makeWanderer } from "../test-support/occupants.js";

const P10 = { kind: "pedestrian", index: 10 };
const P11 = { kind: "pedestrian", index: 11 };
const P12 = { kind: "pedestrian", index: 12 };
const V1 = { kind: "vehicle", index: 1 };
const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

// The centre of tile (3, 2), where pedestrian 10 starts, and of tile (4, 2), where pedestrian 11 starts
const HOME_10 = { tileI: 896, tileJ: 640, tileK: 128 };
const HOME_11 = { tileI: 1152, tileJ: 640, tileK: 128 };

const withDriver = () => enterVehicle(buildSeatLevel(), P10, V1);
const withTwo = () => enterVehicle(withDriver(), P11, V1);
const withThree = () => enterVehicle(withTwo(), P12, V1);

const readPlace = (bytes, offset) => [4, 6, 8].map((field) => readUint16(bytes, offset + field));

describe("readOccupants", () => {
  it("gives no driver and no passenger for a vehicle whose field at +28 is 0", () => {
    assert.deepEqual(readOccupants(buildSeatLevel(), V1), { driver: null, passengers: [], isSound: true });
  });

  it("gives the driver that the vehicle names at +28, and the passengers of the chain of the fields at +34", () => {
    const bytes = buildSeatLevel();
    writeUint16(bytes, 56370 + 28, 922);
    writeUint16(bytes, 33696 + 36, 23596);
    writeUint16(bytes, 33696 + 34, 1106);
    writeUint16(bytes, 33880 + 36, 922);
    writeUint16(bytes, 33880 + 34, 1014);
    writeUint16(bytes, 33788 + 36, 1106);

    assert.deepEqual(readOccupants(bytes, V1), { driver: P10, passengers: [P12, P11], isSound: true });
  });

  it("is not sound when a pedestrian of the chain does not name the one before it at +36, and stops there", () => {
    const bytes = buildSeatLevel();
    writeUint16(bytes, 56370 + 28, 922);
    writeUint16(bytes, 33696 + 36, 23596);
    writeUint16(bytes, 33696 + 34, 1106);

    assert.deepEqual(readOccupants(bytes, V1), { driver: P10, passengers: [], isSound: false });
  });

  it("is not sound when the vehicle names a slot that is not a pedestrian in use, or when the chain loops", () => {
    const notPedestrian = buildSeatLevel();
    writeUint16(notPedestrian, 56370 + 28, 23596);
    const unused = buildSeatLevel();
    writeUint16(unused, 56370 + 28, 2);
    writeUint16(unused, 32776 + 36, 23596);
    const loop = withTwo();
    writeUint16(loop, 33788 + 34, 922);

    assert.deepEqual(readOccupants(notPedestrian, V1), { driver: null, passengers: [], isSound: false });
    assert.deepEqual(readOccupants(unused, V1), { driver: null, passengers: [], isSound: false });
    assert.deepEqual(readOccupants(loop, V1), { driver: P10, passengers: [P11], isSound: false });
  });
});

describe("readSeat", () => {
  it("is null for a pedestrian whose field at +36 is 0, and for an entity that is not a pedestrian", () => {
    assert.equal(readSeat(buildSeatLevel(), P10), null);
    assert.equal(readSeat(withDriver(), V1), null);
  });

  it("gives the vehicle and the role of the driver and of each passenger of the chain", () => {
    const bytes = withThree();

    assert.deepEqual(readSeat(bytes, P10), { vehicle: V1, role: "driver", isSound: true });
    assert.deepEqual(readSeat(bytes, P11), { vehicle: V1, role: "passenger", isSound: true });
    assert.deepEqual(readSeat(bytes, P12), { vehicle: V1, role: "passenger", isSound: true });
    assert.deepEqual([ROLE_DRIVER, ROLE_PASSENGER], ["driver", "passenger"]);
  });

  it("is not sound when the vehicle does not name the pedestrian, and has no vehicle when the chain does not reach one", () => {
    const notNamed = buildSeatLevel();
    writeUint16(notNamed, 33696 + 36, 23596);
    const toPedestrian = buildSeatLevel();
    writeUint16(toPedestrian, 33696 + 36, 1014);

    assert.deepEqual(readSeat(notNamed, P10), { vehicle: V1, role: "driver", isSound: false });
    assert.deepEqual(readSeat(toPedestrian, P10), { vehicle: null, role: "passenger", isSound: false });
  });
});

describe("enterVehicle, the first pedestrian", () => {
  it("becomes the driver: byte 10 = 5, +36 names the vehicle, the vehicle names it at +28, and +85 is byte 40 of the vehicle", () => {
    const bytes = withDriver();

    assert.equal(bytes[33696 + 10], 5);
    assert.equal(readUint16(bytes, 33696 + 36), 23596);
    assert.equal(readUint16(bytes, 56370 + 28), 922);
    assert.equal(bytes[33696 + 85], 100);
    assert.equal(bytes[33696 + 86], 32);
  });

  it("gets the position of the vehicle, its altitude too, and the x and the y of the vehicle at +52 and +54", () => {
    const source = buildSeatLevel();
    writeUint16(source, 56370 + 8, 384);
    const bytes = enterVehicle(source, P10, V1);

    assert.deepEqual(readPlace(bytes, 33696), [1664, 1152, 384]);
    assert.deepEqual([readUint16(bytes, 33696 + 52), readUint16(bytes, 33696 + 54)], [1664, 1152]);
  });

  it("keeps its status and its next status, and names the vehicle as its target at +44", () => {
    const bytes = withDriver();

    assert.equal(bytes[33696 + 25], 0);
    assert.equal(bytes[33696 + 88], 0);
    assert.equal(readUint16(bytes, 33696 + 44), 23596);
  });

  it("changes only these bytes, and goes first into the list of the tile of the vehicle", () => {
    const source = buildSeatLevel();
    const bytes = enterVehicle(source, P10, V1);

    assert.deepEqual(listChangedPositions(source, bytes), [
      524, 525, 1042, 1043, 33696, 33697, 33701, 33703, 33706, 33732, 33733, 33740, 33741, 33748, 33749, 33750, 33751, 33781, 56372,
      56373, 56398, 56399,
    ]);
    assert.equal(readUint16(bytes, 1042), 922);
    assert.equal(readUint16(bytes, 33696), 23596);
    assert.equal(readUint16(bytes, 56370 + 2), 922);
    assert.deepEqual(validateLevelLinks(bytes), []);
  });

  it("does not change the bytes that it receives", () => {
    const source = buildSeatLevel();
    const copy = source.slice();

    enterVehicle(source, P10, V1);

    assert.deepEqual(source, copy);
  });

  it("clears the current speed at +84 and the hit flags at +12 and +13, like the game code", () => {
    const source = buildSeatLevel();
    source[33696 + 84] = 21;
    source[33696 + 12] = 3;
    source[33696 + 13] = 1;
    const bytes = enterVehicle(source, P10, V1);

    assert.deepEqual([bytes[33696 + 84], bytes[33696 + 12], bytes[33696 + 13]], [0, 0, 0]);
  });

  it("keeps the status and the target of a pedestrian that is in a step of its script", () => {
    const source = giveScriptStart(buildSeatLevel(), 10, 5, 3);
    writeUint16(source, 33696 + 44, 77);
    const bytes = enterVehicle(source, P10, V1);

    assert.equal(bytes[33696 + 25], 3);
    assert.equal(bytes[33696 + 88], 3);
    assert.equal(readUint16(bytes, 33696 + 44), 77);
    assert.equal(readUint16(bytes, 33696 + 38), 40);
  });

  it("takes its weapons with it: each one gets the position of the vehicle and is in the list of that tile", () => {
    const bytes = enterVehicle(armSeatPedestrian(buildSeatLevel(), 10, 7), P10, V1);

    assert.deepEqual(readPlace(bytes, 71016 + 7 * 36), [1664, 1152, 128]);
    assert.equal(readUint16(bytes, 1042), 71016 + 7 * 36 - 32774);
    assert.equal(readUint16(bytes, 524), 0);
    assert.deepEqual(validateLevelLinks(bytes), []);
  });
});

describe("enterVehicle, a later pedestrian", () => {
  it("becomes a passenger: status 8, byte 10 = 13, +88 = 6, +36 names the driver and the driver names it at +34", () => {
    const bytes = withTwo();

    assert.equal(bytes[33788 + 25], 8);
    assert.equal(bytes[33788 + 10], 13);
    assert.equal(bytes[33788 + 88], 6);
    assert.equal(readUint16(bytes, 33788 + 36), 922);
    assert.equal(readUint16(bytes, 33696 + 34), 1014);
    assert.equal(readUint16(bytes, 33788 + 34), 0);
    assert.equal(readUint16(bytes, 56370 + 28), 922);
  });

  it("keeps its speed at +85, and gets the position and the x and the y of the vehicle at +52 and +54", () => {
    const bytes = withTwo();

    assert.equal(bytes[33788 + 85], 32);
    assert.deepEqual(readPlace(bytes, 33788), [1664, 1152, 128]);
    assert.deepEqual([readUint16(bytes, 33788 + 52), readUint16(bytes, 33788 + 54), readUint16(bytes, 33788 + 44)], [1664, 1152, 23596]);
  });

  it("changes only these bytes", () => {
    const source = withDriver();
    const bytes = enterVehicle(source, P11, V1);

    assert.deepEqual(listChangedPositions(source, bytes), [
      526, 527, 1042, 33698, 33699, 33730, 33731, 33788, 33789, 33793, 33795, 33798, 33813, 33824, 33825, 33832, 33833, 33840, 33841,
      33842, 33843, 33876,
    ]);
    assert.deepEqual(validateLevelLinks(bytes), []);
  });

  it("goes to the end of the chain: the third pedestrian names the second one", () => {
    const bytes = withThree();

    assert.equal(readUint16(bytes, 33880 + 36), 1014);
    assert.equal(readUint16(bytes, 33788 + 34), 1106);
    assert.equal(readUint16(bytes, 33880 + 34), 0);
    assert.deepEqual(readOccupants(bytes, V1), { driver: P10, passengers: [P11, P12], isSound: true });
  });
});

describe("checkEnterVehicle", () => {
  it("accepts a pedestrian that stands, one that walks around and one that runs its script", () => {
    const bytes = giveScriptStart(makeWanderer(buildSeatLevel(), 11), 12, 5, 1);

    assert.deepEqual([P10, P11, P12].map((ref) => checkEnterVehicle(bytes, ref, V1)), [null, null, null]);
  });

  it("refuses an entity of the wrong kind and a slot that is not in use", () => {
    const bytes = buildSeatLevel();

    assert.equal(checkEnterVehicle(bytes, V1, V1), "only a pedestrian gets in a vehicle");
    assert.equal(checkEnterVehicle(bytes, P10, P11), "pedestrian 11 is not a vehicle");
    assert.equal(checkEnterVehicle(bytes, { kind: "pedestrian", index: 20 }, V1), "the slot is not in use");
    assert.equal(checkEnterVehicle(bytes, P10, { kind: "vehicle", index: 2 }), "vehicle 2 is not in use");
  });

  it("refuses a pedestrian that is inside a vehicle already", () => {
    assert.equal(checkEnterVehicle(withDriver(), P10, V1), "it is inside vehicle 1 already");
  });

  it("refuses a dead pedestrian, by bit 1 of byte 11 or by the status 26", () => {
    const byFlag = buildSeatLevel();
    byFlag[33696 + 11] = 17;
    const byStatus = buildSeatLevel();
    byStatus[33696 + 25] = 26;

    assert.equal(checkEnterVehicle(byFlag, P10, V1), "it is dead");
    assert.equal(checkEnterVehicle(byStatus, P10, V1), "it is dead");
  });

  it("refuses a pedestrian whose byte 10 is not 4, the value of a pedestrian on the map", () => {
    const bytes = buildSeatLevel();
    bytes[33696 + 10] = 13;

    assert.equal(checkEnterVehicle(bytes, P10, V1), "its byte 10 is 13, and a pedestrian on the map has 4");
  });

  it("refuses a pedestrian of the slots 0 to 7, the block of the human player", () => {
    const bytes = buildSeatLevel();
    placeList(bytes, 8, 8, [32776 + 7 * 92], [1]);
    bytes[32776 + 7 * 92 + 10] = 4;

    assert.equal(
      checkEnterVehicle(bytes, { kind: "pedestrian", index: 7 }, V1),
      "the slots 0 to 7 belong to the human player: the game deletes the pedestrians of these slots that are not in the squad"
    );
    assert.equal(checkEnterVehicle(bytes, { kind: "pedestrian", index: 8 }, V1), "the slot is not in use");
  });

  it("refuses a train head and a train car, a vehicle that burns, a wreck and a subtype of no family", () => {
    const reasons = [5, 6, 9, 15, 16, 21, 14].map((subtype) => {
      const bytes = buildSeatLevel();
      bytes[56370 + 25] = subtype;

      return checkEnterVehicle(bytes, P10, V1);
    });

    assert.deepEqual(reasons, [
      "vehicle 1 is a train head: the editor does not change a train",
      "vehicle 1 is a train head: the editor does not change a train",
      "vehicle 1 is a train car: the editor does not change a train",
      "vehicle 1 burns",
      "vehicle 1 is a wreck",
      "the subtype 21 of vehicle 1 is not known",
      null,
    ]);
  });

  it("refuses a vehicle whose chain of occupants is broken", () => {
    const bytes = buildSeatLevel();
    writeUint16(bytes, 56370 + 28, 1014);

    assert.equal(checkEnterVehicle(bytes, P10, V1), "the seat links of vehicle 1 are broken");
  });

  it("accepts as a driver the statuses of the drivers of the game files, and refuses a status in the middle of a different action", () => {
    const reasons = [1, 3, 5, 13, 40, 14, 15, 8].map((status) => checkEnterVehicle(giveScriptStart(buildSeatLevel(), 10, 5, status), P10, V1));

    assert.deepEqual(reasons, [
      null,
      null,
      null,
      null,
      null,
      "its status is 14: a driver of the game files has the status 0, 1, 3, 5, 13, 29 or 40",
      "its status is 15: a driver of the game files has the status 0, 1, 3, 5, 13, 29 or 40",
      "its status is 8: a driver of the game files has the status 0, 1, 3, 5, 13, 29 or 40",
    ]);
  });

  it("accepts as a passenger only a pedestrian in a default state, because a passenger gets the status 8", () => {
    const reasons = [1, 3, 13, 40].map((status) => checkEnterVehicle(giveScriptStart(withDriver(), 11, 5, status), P11, V1));

    assert.deepEqual(reasons, [
      null,
      "its status is 3: a passenger gets the status 8, so only the status 0, 1 or 29 can come back",
      "its status is 13: a passenger gets the status 8, so only the status 0, 1 or 29 can come back",
      "its status is 40: a passenger gets the status 8, so only the status 0, 1 or 29 can come back",
    ]);
  });

  it("refuses a pedestrian that cannot leave the list of its tile, and one whose weapon is not at its position", () => {
    const broken = buildSeatLevel();
    writeUint16(broken, 33696 + 2, 1014);
    const armed = armSeatPedestrian(buildSeatLevel(), 10, 7);
    writeUint16(armed, 71016 + 7 * 36 + 4, 900);

    assert.equal(checkEnterVehicle(broken, P10, V1), "the entity list of its tile has broken links");
    assert.equal(checkEnterVehicle(armed, P10, V1), "weapon 7 is not at its position");
  });

  it("refuses a tile of the vehicle whose list starts wrongly", () => {
    const bytes = buildSeatLevel();
    writeUint16(bytes, 56370 + 2, 1198);

    assert.equal(checkEnterVehicle(bytes, P10, V1), "the entity list of the target tile has broken links");
  });

  it("makes enterVehicle throw with the reason", () => {
    assert.throws(() => enterVehicle(withDriver(), P10, V1), /Cannot put pedestrian 10 in vehicle 1: it is inside vehicle 1 already/);
  });
});

describe("leaveVehicle", () => {
  it("of a driver that goes back to its old place restores each byte", () => {
    const source = buildSeatLevel();

    assert.deepEqual(leaveVehicle(enterVehicle(source, P10, V1), P10, HOME_10), source);
  });

  it("of a passenger that stood restores each byte: status 0 and +88 = 0", () => {
    const source = withDriver();

    assert.deepEqual(leaveVehicle(enterVehicle(source, P11, V1), P11, HOME_11), source);
  });

  it("of a passenger that walked around restores the status 29 by bit 16 of byte 11. Only the current speed at +84 stays 0", () => {
    const source = makeWanderer(withDriver(), 11);
    const back = leaveVehicle(enterVehicle(source, P11, V1), P11, HOME_11);

    assert.deepEqual(listChangedPositions(source, back), [33788 + 84]);
    assert.deepEqual([back[33788 + 25], back[33788 + 88], back[33788 + 84], back[33788 + 10]], [29, 29, 0, 4]);
  });

  it("of a passenger with a script gives the status 1, which runs the current step", () => {
    const source = giveScriptStart(withDriver(), 11, 5, 1);
    const back = leaveVehicle(enterVehicle(source, P11, V1), P11, HOME_11);

    assert.deepEqual(back, source);
    assert.deepEqual([back[33788 + 25], back[33788 + 88]], [1, 1]);
  });

  it("of a driver keeps its status, puts +85 back to the speed on foot at +86 and clears +36, +52 and +54", () => {
    const source = giveScriptStart(buildSeatLevel(), 10, 5, 3);
    const back = leaveVehicle(enterVehicle(source, P10, V1), P10, { tileI: 1920, tileJ: 1152, tileK: 128 });

    assert.deepEqual([back[33696 + 25], back[33696 + 88], back[33696 + 10], back[33696 + 85]], [3, 3, 4, 32]);
    assert.deepEqual([36, 52, 54].map((field) => readUint16(back, 33696 + field)), [0, 0, 0]);
    assert.equal(readUint16(back, 56370 + 28), 0);
    assert.deepEqual(readPlace(back, 33696), [1920, 1152, 128]);
    assert.deepEqual(validateLevelLinks(back), []);
  });

  it("keeps the target at +44 of a driver in a step of its script, also when it names the vehicle", () => {
    const source = giveScriptStart(buildSeatLevel(), 10, 5, 5);
    writeUint16(source, 33696 + 44, 23596);
    const back = leaveVehicle(enterVehicle(source, P10, V1), P10, HOME_10);

    assert.deepEqual(back, source);
  });

  it("clears the target at +44 of a standing driver only when it names the vehicle", () => {
    const inside = withDriver();
    writeUint16(inside, 33696 + 44, 1014);

    assert.equal(readUint16(leaveVehicle(inside, P10, HOME_10), 33696 + 44), 1014);
    assert.equal(readUint16(leaveVehicle(withDriver(), P10, HOME_10), 33696 + 44), 0);
  });

  it("keeps a target at +44 that is not the vehicle", () => {
    const source = giveScriptStart(buildSeatLevel(), 10, 5, 13);
    writeUint16(source, 33696 + 44, 300);
    const back = leaveVehicle(enterVehicle(source, P10, V1), P10, HOME_10);

    assert.equal(readUint16(back, 33696 + 44), 300);
  });

  it("of a passenger in the middle of the chain links the one before it to the one after it", () => {
    const bytes = leaveVehicle(withThree(), P11, HOME_11);

    assert.equal(readUint16(bytes, 33696 + 34), 1106);
    assert.equal(readUint16(bytes, 33880 + 36), 922);
    assert.deepEqual([readUint16(bytes, 33788 + 34), readUint16(bytes, 33788 + 36)], [0, 0]);
    assert.deepEqual(readOccupants(bytes, V1), { driver: P10, passengers: [P12], isSound: true });
    assert.deepEqual(validateLevelLinks(bytes), []);
  });

  it("of the last passenger ends the chain at the one before it", () => {
    const bytes = leaveVehicle(withThree(), P12, { tileI: 1408, tileJ: 640, tileK: 128 });

    assert.equal(readUint16(bytes, 33788 + 34), 0);
    assert.deepEqual(readOccupants(bytes, V1), { driver: P10, passengers: [P11], isSound: true });
  });

  it("clears the current speed at +84 and the hit flags at +12 and +13, like the game code", () => {
    const inside = withDriver();
    inside[33696 + 84] = 60;
    inside[33696 + 12] = 3;
    inside[33696 + 13] = 1;
    const back = leaveVehicle(inside, P10, HOME_10);

    assert.deepEqual([back[33696 + 84], back[33696 + 12], back[33696 + 13]], [0, 0, 0]);
  });

  it("takes the weapons of the pedestrian to the new place", () => {
    const source = armSeatPedestrian(buildSeatLevel(), 10, 7);
    const back = leaveVehicle(enterVehicle(source, P10, V1), P10, HOME_10);

    assert.deepEqual(back, source);
  });

  it("does not change the bytes that it receives", () => {
    const source = withDriver();
    const copy = source.slice();

    leaveVehicle(source, P10, HOME_10);

    assert.deepEqual(source, copy);
  });
});

describe("checkLeaveVehicle", () => {
  it("refuses a pedestrian that is not inside a vehicle, and an entity that is not a pedestrian", () => {
    assert.equal(checkLeaveVehicle(buildSeatLevel(), P10, HOME_10, MAP_SIZE), "it is not inside a vehicle");
    assert.equal(checkLeaveVehicle(withDriver(), V1, HOME_10, MAP_SIZE), "it is not inside a vehicle");
  });

  it("refuses the driver while the vehicle has passengers", () => {
    assert.equal(checkLeaveVehicle(withTwo(), P10, HOME_10, MAP_SIZE), "it is the driver of vehicle 1, which has 1 passenger: take the passengers out first");
    assert.equal(checkLeaveVehicle(withThree(), P10, HOME_10, MAP_SIZE), "it is the driver of vehicle 1, which has 2 passengers: take the passengers out first");
    assert.equal(checkLeaveVehicle(withTwo(), P11, HOME_11, MAP_SIZE), null);
  });

  it("refuses a broken chain", () => {
    const bytes = withTwo();
    writeUint16(bytes, 33696 + 34, 0);

    assert.equal(checkLeaveVehicle(bytes, P11, HOME_11, MAP_SIZE), "the seat links of vehicle 1 are broken");
  });

  it("refuses a place outside the map, on the border of the map, and a tile whose list starts wrongly", () => {
    const bytes = withDriver();
    writeUint16(bytes, 33972 + 2, 1014);

    assert.equal(checkLeaveVehicle(bytes, P10, { tileI: 128 * 256, tileJ: 640, tileK: 128 }, MAP_SIZE), "the position is outside the map");
    assert.match(checkLeaveVehicle(bytes, P10, { tileI: 128, tileJ: 640, tileK: 128 }, MAP_SIZE), /^the game moves an entity outside the columns 1 to 126/);
    assert.equal(checkLeaveVehicle(bytes, P10, { tileI: 1920, tileJ: 640, tileK: 128 }, MAP_SIZE), "the entity list of the target tile has broken links");
    assert.equal(checkLeaveVehicle(bytes, P10, HOME_10, MAP_SIZE), null);
  });

  it("uses the size of the level file when no map size comes in, and makes leaveVehicle throw with the reason", () => {
    const high = { tileI: 896, tileJ: 640, tileK: 20 * 128 };

    assert.equal(checkLeaveVehicle(withDriver(), P10, high, MAP_SIZE), "the position is outside the map");
    assert.equal(checkLeaveVehicle(withDriver(), P10, high), null);
    assert.throws(() => leaveVehicle(buildSeatLevel(), P10, HOME_10), /Cannot take pedestrian 10 out: it is not inside a vehicle/);
  });
});

describe("listSeatWarnings", () => {
  // 2 players and 8 agents for each computer player: the agents of player 1 are the pedestrians of group 2 from slot 8
  const withComputerAgent = () => {
    const bytes = buildSeatLevel();
    bytes[114082] = 2;
    bytes[114083] = 8;
    bytes[33696 + 28] = 2;

    return bytes;
  };

  it("is empty for a pedestrian that the game does not change", () => {
    assert.deepEqual(listSeatWarnings(buildSeatLevel(), P10), []);
  });

  it("warns for a pedestrian that the setup of the level makes an agent of a computer player", () => {
    assert.deepEqual(listSeatWarnings(withComputerAgent(), P10), [
      "The setup of the level makes this pedestrian an agent of a computer player. From the game code, the game sets its status to 0 when the level starts. No agent of the game files is inside a vehicle, so what the game does with it is not known.",
    ]);
    assert.deepEqual(listSeatWarnings(withComputerAgent(), P11), []);
  });

  it("warns for a pedestrian that walks around and becomes or is the driver, and not for a passenger", () => {
    const bytes = makeWanderer(makeWanderer(buildSeatLevel(), 10), 11);
    const text = "This pedestrian walks around (status 29). No driver of the game files has this status, so what the game does with it is not known.";

    assert.deepEqual(listSeatWarnings(bytes, P10, V1), [text]);
    assert.deepEqual(listSeatWarnings(bytes, P10), []);
    assert.deepEqual(listSeatWarnings(enterVehicle(bytes, P10, V1), P10), [text]);
    assert.deepEqual(listSeatWarnings(enterVehicle(bytes, P10, V1), P11, V1), []);
  });
});

describe("listSeatWarnings for a passenger with a wrong status", () => {
  it("does not warn about a driver for a passenger, also when its status is 29", () => {
    const bytes = withTwo();
    bytes[33788 + 25] = 29;

    assert.deepEqual(listSeatWarnings(bytes, P11), []);
  });
});

describe("checkOccupantFindings", () => {
  it("finds nothing in a level with a driver and passengers that the editor made", () => {
    const bytes = withThree();

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()), []);
  });

  it("reports a broken chain of a vehicle as an error when the loaded file does not have it, and as information when it has", () => {
    const loaded = buildSeatLevel();
    const bytes = buildSeatLevel();
    writeUint16(bytes, vehicleAt(1) + 28, 1014);
    const text = "the seat links of vehicle 1 are broken: it names pedestrian 11, which does not name it";

    assert.deepEqual(checkOccupantFindings(bytes, loaded), [{ category: "seat-chain", severity: "error", text, ref: V1 }]);
    assert.deepEqual(checkOccupantFindings(bytes, bytes), [
      { category: "seat-chain", severity: "info", text: `the loaded file has this already: ${text}`, ref: V1 },
    ]);
    assert.equal(CHECK_SEAT_CHAIN, "seat-chain");
  });

  it("reports a pedestrian that names a vehicle whose chain does not hold it", () => {
    const bytes = buildSeatLevel();
    writeUint16(bytes, 33696 + 36, 23596);

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()), [
      { category: "seat-chain", severity: "error", text: "pedestrian 10 names vehicle 1 at +36, and the chain of that vehicle does not hold it", ref: P10 },
    ]);
  });

  it("reports an occupant that is not at the x and the y of its vehicle", () => {
    const bytes = withTwo();
    writeUint16(bytes, 33788 + 4, 1700);

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()), [
      { category: "seat-place", severity: "error", text: "pedestrian 11 is inside vehicle 1 and is not at its position", ref: P11 },
    ]);
    assert.equal(CHECK_SEAT_PLACE, "seat-place");
  });

  it("reports an occupant that has the x of its vehicle and not its y", () => {
    const bytes = withDriver();
    writeUint16(bytes, 33696 + 6, 1160);

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()).map(({ category, text }) => `${category}: ${text}`), [
      "seat-place: pedestrian 10 is inside vehicle 1 and is not at its position",
    ]);
  });

  it("reports a driver with the speed of the vehicle and a byte 10 that is not 5", () => {
    const bytes = withDriver();
    bytes[33696 + 10] = 4;

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()).map(({ category }) => category), ["seat-state"]);
  });

  it("reports a driver and a passenger whose bytes do not follow the rule of the game files", () => {
    const bytes = withTwo();
    bytes[33696 + 85] = 32;
    bytes[33788 + 25] = 0;

    assert.deepEqual(checkOccupantFindings(bytes, buildSeatLevel()), [
      { category: "seat-state", severity: "error", text: "pedestrian 10 drives vehicle 1 and does not have byte 10 = 5 and the speed of the vehicle at +85", ref: P10 },
      { category: "seat-state", severity: "error", text: "pedestrian 11 is a passenger of vehicle 1 and does not have the status 8 and byte 10 = 13", ref: P11 },
    ]);
    assert.equal(CHECK_SEAT_STATE, "seat-state");
  });
});
