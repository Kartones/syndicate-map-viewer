import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { OBJECT_ORIENTATIONS, TURN_NO_DIRECTION, TURN_TIMER, TURN_TWO_PICTURES, TURN_UNKNOWN, objectAnimation, objectTurnKind } from "./game-objects.js";

const animationsOf = (subtype, baseAnim = 0) => [0, 64, 128, 192].map((orientation) => objectAnimation(subtype, orientation, baseAnim));

describe("objectAnimation", () => {
  it("gives a phone booth and a window one picture for 0 and 128 and the next one for 64 and 192", () => {
    assert.deepEqual(animationsOf(1), [618, 619, 618, 619]);
    assert.deepEqual([2, 3, 18, 19, 20, 21].map((subtype) => objectAnimation(subtype, 64, 0)), [621, 623, 553, 551, 555, 557]);
    assert.deepEqual([31, 32, 95, 96, 159, 160, 223, 224].map((orientation) => objectAnimation(19, orientation, 0)), [550, 551, 551, 550, 550, 551, 551, 550]);
  });

  it("adds the index to the base animation of a neon sign", () => {
    assert.deepEqual(animationsOf(10, 700), [700, 701, 700, 701]);
  });

  it("adds 0, 2, 4 or 6 for the state of a door to its base animation, which sets the style", () => {
    assert.deepEqual([12, 13, 14, 15].map((subtype) => objectAnimation(subtype, 0, 1077)), [1077, 1079, 1081, 1083]);
    assert.deepEqual([12, 13, 14, 15].map((subtype) => objectAnimation(subtype, 192, 1109)), [1110, 1112, 1114, 1116]);
  });

  it("gives a window with a light the pictures 1959 to 1968, and the hidden phase the picture of subtype 32", () => {
    assert.deepEqual([32, 33, 34, 35, 36, 37].map((subtype) => objectAnimation(subtype, 0, 0)), [1959, 1961, 1963, 1965, 1967, 1959]);
    assert.equal(objectAnimation(36, 64, 0), 1968);
  });

  it("compares the orientation of a gate with 0 and 128 exactly", () => {
    assert.deepEqual(animationsOf(38), [395, 392, 395, 392]);
    assert.deepEqual([1, 127, 129, 255].map((orientation) => objectAnimation(38, orientation, 0)), [392, 392, 392, 392]);
    assert.deepEqual([39, 40, 41].map((subtype) => [objectAnimation(subtype, 128, 0), objectAnimation(subtype, 64, 0)]), [[396, 393], [397, 394], [395, 392]]);
  });

  it("gives a tree a picture from its base animation, with no direction", () => {
    assert.deepEqual([0, 1, 2, 3].map((baseAnim) => objectAnimation(22, 64, baseAnim)), [558, 227, 230, 233]);
    assert.deepEqual([objectAnimation(23, 0, 0), objectAnimation(24, 192, 3)], [559, 235]);
    assert.equal(objectAnimation(22, 0, 4), null);
  });

  it("gives one picture to a traffic light phase, a trash bin, a mail box and an advertisement", () => {
    assert.deepEqual([5, 6, 7, 8, 25, 26, 27].map((subtype) => objectAnimation(subtype, 64, 9)), [1040, 1041, 1042, 1043, 561, 562, 563]);
    assert.deepEqual(animationsOf(31, 812), [812, 812, 812, 812]);
  });

  it("has no rule for the subtypes 11, 17 and 28 and for a subtype that the game files do not use", () => {
    assert.deepEqual([0, 4, 9, 11, 16, 17, 28, 29, 30, 42].map((subtype) => objectAnimation(subtype, 0, 5)), Array(10).fill(null));
  });
});

describe("objectTurnKind", () => {
  it("tells that a turn selects one of two pictures", () => {
    assert.deepEqual([1, 2, 3, 10, 12, 13, 14, 15, 18, 19, 20, 21, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41].map(objectTurnKind), Array(22).fill(TURN_TWO_PICTURES));
    assert.deepEqual(OBJECT_ORIENTATIONS, [0, 64]);
  });

  it("tells that the orientation of a traffic light is a timer", () => {
    assert.deepEqual([5, 6, 7, 8].map(objectTurnKind), Array(4).fill(TURN_TIMER));
  });

  it("tells that a tree, a trash bin, a mail box and an advertisement have no direction", () => {
    assert.deepEqual([22, 23, 24, 25, 26, 27, 31].map(objectTurnKind), Array(7).fill(TURN_NO_DIRECTION));
  });

  it("tells that no rule is known for the other subtypes", () => {
    assert.deepEqual([0, 4, 9, 11, 17, 28, 42].map(objectTurnKind), Array(7).fill(TURN_UNKNOWN));
  });
});
