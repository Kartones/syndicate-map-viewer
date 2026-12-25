import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { describeGroup, describePedestrianFlags10, describePedestrianFlags11, describeSubtype, describeTargets } from "./game-names.js";

describe("describeSubtype", () => {
  it("names the family of each vehicle subtype of the game files, with FreeSynd as the source", () => {
    assert.deepEqual([13, 36, 1, 9, 40, 5, 28, 17].map((subtype) => describeSubtype("vehicle", subtype)), [
      "13 (regular car, FreeSynd)",
      "36 (police car, FreeSynd)",
      "1 (large armored vehicle, FreeSynd)",
      "9 (train car, FreeSynd)",
      "40 (ambulance, FreeSynd)",
      "5 (train head, FreeSynd)",
      "28 (small armored vehicle, FreeSynd)",
      "17 (fire engine, FreeSynd)",
    ]);
  });

  it("names the four states of a vehicle family: two normal states, burning and wreck", () => {
    assert.deepEqual([13, 14, 15, 16, 4, 43].map((subtype) => describeSubtype("vehicle", subtype)), [
      "13 (regular car, FreeSynd)",
      "14 (regular car, FreeSynd)",
      "15 (regular car, burning, FreeSynd)",
      "16 (regular car, wreck, FreeSynd)",
      "4 (large armored vehicle, wreck, FreeSynd)",
      "43 (ambulance, wreck, FreeSynd)",
    ]);
  });

  it("names the object subtypes from the handlers of the game code, with no source", () => {
    assert.deepEqual([1, 2, 3, 5, 8, 10, 12, 13, 14, 15, 18, 19, 20, 21].map((subtype) => describeSubtype("object", subtype)), [
      "1 (phone booth)",
      "2 (phone booth, on fire)",
      "3 (phone booth, wreck)",
      "5 (traffic light, phase 1)",
      "8 (traffic light, phase 4)",
      "10 (neon sign)",
      "12 (door, closed)",
      "13 (door, opens)",
      "14 (door, open)",
      "15 (door, closes)",
      "18 (window, style 1)",
      "19 (window, style 2)",
      "20 (window that breaks)",
      "21 (broken window)",
    ]);
    assert.deepEqual([22, 23, 24, 25, 26, 27, 31, 32, 35, 37, 38, 39, 40, 41].map((subtype) => describeSubtype("object", subtype)), [
      "22 (tree)",
      "23 (tree, on fire)",
      "24 (tree, burnt)",
      "25 (trash bin)",
      "26 (mail box)",
      "27 (mail box after a hit)",
      "31 (advertisement on a wall)",
      "32 (building window with a light that goes on and off)",
      "35 (building window with a light that goes on and off)",
      "37 (building window with a light, in the phase that the game does not draw)",
      "38 (gate for vehicles, closed)",
      "39 (gate for vehicles, opens)",
      "40 (gate for vehicles, open)",
      "41 (gate for vehicles, closes)",
    ]);
  });

  it("gives one name to the subtypes 32 to 36, the drawn phases of a building window with a light", () => {
    assert.deepEqual([32, 33, 34, 35, 36].map((subtype) => describeSubtype("object", subtype)), [
      "32 (building window with a light that goes on and off)",
      "33 (building window with a light that goes on and off)",
      "34 (building window with a light that goes on and off)",
      "35 (building window with a light that goes on and off)",
      "36 (building window with a light that goes on and off)",
    ]);
  });

  it("says not known for the object subtypes of the game files that have no name", () => {
    assert.deepEqual([11, 17, 28].map((subtype) => describeSubtype("object", subtype)), ["11 (not known)", "17 (not known)", "28 (not known)"]);
  });

  it("gives only the number for a subtype outside the tables and for a kind with no table", () => {
    assert.equal(describeSubtype("vehicle", 21), "21");
    assert.equal(describeSubtype("vehicle", 44), "44");
    assert.equal(describeSubtype("vehicle", 0), "0");
    assert.equal(describeSubtype("object", 99), "99");
    assert.equal(describeSubtype("pedestrian", 13), "13");
    assert.equal(describeSubtype("weapon", 14), "14");
  });

  it("names a weapon subtype from the table of the game program, with no source", () => {
    assert.deepEqual([5, 6, 16].map((subtype) => describeSubtype("weapon", subtype)), ["5 (uzi)", "6 (mini-gun)", "16 (auto mapper)"]);
  });
});

describe("describeGroup", () => {
  it("names the agent from the game code and the other groups from FreeSynd", () => {
    assert.deepEqual([1, 2, 4, 8, 16, 3].map(describeGroup), [
      "1 (civilian, FreeSynd)",
      "2 (agent)",
      "4 (police, FreeSynd)",
      "8 (guard, FreeSynd)",
      "16 (criminal, FreeSynd)",
      "3",
    ]);
  });
});

describe("describePedestrianFlags10 and describePedestrianFlags11", () => {
  it("name the bits of byte 10 of a pedestrian, from the game code", () => {
    assert.deepEqual([4, 5, 13, 0, 6].map(describePedestrianFlags10), [
      "4 (in the list of a tile)",
      "5 (in a vehicle or a dead body, in the list of a tile)",
      "13 (in a vehicle or a dead body, in the list of a tile, hidden or busy)",
      "0 (no flag)",
      "6 (bit 2 not known, in the list of a tile)",
    ]);
  });

  it("name the bits of byte 11 of a pedestrian, from the game code", () => {
    assert.deepEqual([0, 16, 17, 1, 128].map(describePedestrianFlags11), [
      "0 (no flag)",
      "16 (walks around by default)",
      "17 (dead, walks around by default)",
      "1 (dead)",
      "128 (bit 128 not known)",
    ]);
  });
});

describe("describeTargets", () => {
  it("names the kinds of pedestrians that the computer agents shoot at, one for each bit of the byte at 114088", () => {
    assert.deepEqual([0, 2, 3, 23, 119].map(describeTargets), [
      "0 (no target)",
      "2 (agents of the human player)",
      "3 (police, agents of the human player)",
      "23 (police, agents of the human player, agents of other computer players, civilians)",
      "119 (police, agents of the human player, agents of other computer players, civilians, guards, criminals)",
    ]);
  });

  it("does not name the bits 8 and 128, which the game does not read", () => {
    assert.equal(describeTargets(31), "31 (police, agents of the human player, agents of other computer players, civilians)");
    assert.equal(describeTargets(136), "136 (no target)");
  });
});
