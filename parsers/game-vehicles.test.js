import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  VEHICLE_ORIENTATIONS,
  describeVehicleState,
  isTrainSubtype,
  snapVehicleOrientation,
  vehicleAnimation,
  vehicleFamilyName,
  vehicleStartHealth,
} from "./game-vehicles.js";

describe("vehicleAnimation", () => {
  it("gives a road vehicle in a normal state the first animation of its family plus one of 8 directions", () => {
    assert.deepEqual([0, 64, 128, 192].map((orientation) => vehicleAnimation(13, orientation, 0)), [446, 448, 450, 452]);
    assert.deepEqual([15, 16, 47, 48, 239, 240].map((orientation) => vehicleAnimation(14, orientation, 0)), [446, 447, 447, 448, 453, 446]);
  });

  it("knows the first animation of each family of road vehicles", () => {
    assert.deepEqual([1, 2, 17, 18, 28, 29, 36, 37, 40, 41].map((subtype) => vehicleAnimation(subtype, 64, 0)), [
      402, 402, 520, 520, 536, 536, 472, 472, 496, 496,
    ]);
  });

  it("gives a road vehicle that burns or is a wreck one of 4 directions, 8 and 12 after the first animation", () => {
    assert.deepEqual([0, 64, 128, 192].map((orientation) => vehicleAnimation(15, orientation, 0)), [454, 455, 456, 457]);
    assert.deepEqual([0, 31, 32, 192].map((orientation) => vehicleAnimation(16, orientation, 0)), [458, 458, 459, 461]);
    assert.deepEqual([vehicleAnimation(3, 128, 0), vehicleAnimation(4, 128, 0), vehicleAnimation(43, 0, 0)], [410, 414, 506]);
  });

  it("gives a train head one of 4 directions in each state", () => {
    assert.deepEqual([5, 6, 7, 8].map((subtype) => vehicleAnimation(subtype, 64, 0)), [417, 417, 421, 425]);
    assert.equal(vehicleAnimation(5, 192, 0), 419);
  });

  it("gives a train car 428 plus 6 times its base animation plus one of 2 directions", () => {
    assert.deepEqual([0, 64, 128, 192].map((orientation) => vehicleAnimation(9, orientation, 0)), [428, 429, 428, 429]);
    assert.deepEqual([vehicleAnimation(9, 64, 2), vehicleAnimation(10, 192, 1), vehicleAnimation(11, 0, 1), vehicleAnimation(12, 64, 2)], [441, 435, 436, 445]);
  });

  it("has no animation for a subtype that is in no family", () => {
    assert.deepEqual([0, 21, 27, 32, 35, 44].map((subtype) => vehicleAnimation(subtype, 0, 0)), [null, null, null, null, null, null]);
  });
});

describe("the directions of a vehicle", () => {
  it("are the four values that the game snaps a vehicle to", () => {
    assert.deepEqual(VEHICLE_ORIENTATIONS.map(({ value }) => value), [0, 64, 128, 192]);
    assert.deepEqual(VEHICLE_ORIENTATIONS.map(({ toward }) => toward), ["larger rows", "larger columns", "smaller rows", "smaller columns"]);
  });

  it("snaps an orientation to the nearest of the four", () => {
    assert.deepEqual([0, 31, 32, 95, 96, 160, 223, 224, 255].map(snapVehicleOrientation), [0, 0, 64, 64, 128, 192, 192, 0, 0]);
  });
});

describe("the family of a vehicle", () => {
  it("names the state from the place of the subtype in its family of four", () => {
    assert.deepEqual([13, 14, 15, 16].map(describeVehicleState), ["normal, state 1 of 2", "normal, state 2 of 2", "burning", "wreck"]);
    assert.deepEqual([4, 7, 31, 42].map(describeVehicleState), ["wreck", "burning", "wreck", "burning"]);
    assert.equal(describeVehicleState(21), null);
  });

  it("knows the subtypes of a train that works: the two normal states of a head and of a car", () => {
    assert.deepEqual([5, 6, 9, 10].map(isTrainSubtype), [true, true, true, true]);
    assert.deepEqual([4, 7, 8, 11, 12, 13, 21].map(isTrainSubtype), Array(7).fill(false));
  });

  it("names the family", () => {
    assert.deepEqual([1, 8, 12, 14, 19, 28, 39, 40].map(vehicleFamilyName), [
      "large armored vehicle", "train head", "train car", "regular car", "fire engine", "small armored vehicle", "police car", "ambulance",
    ]);
    assert.equal(vehicleFamilyName(24), null);
  });

  it("gives the health that the game sets for a normal state, and none for the other states", () => {
    assert.deepEqual([1, 2, 5, 6, 9, 10, 13, 14, 17, 18, 28, 29, 36, 37, 40, 41].map(vehicleStartHealth), [
      600, 600, 100, 100, 80, 80, 30, 30, 40, 40, 10, 10, 120, 120, 115, 115,
    ]);
    assert.deepEqual([3, 4, 15, 16, 21].map(vehicleStartHealth), [null, null, null, null, null]);
  });
});
