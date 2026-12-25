import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { addRuleAnimations, buildAnimation } from "../test-support/animation.js";
import { directionIndex, listDirectionFrames, planEntityPicture, planPedestrianPicture } from "./direction.js";

const ANIMATION = buildAnimation();

// Walks to direction 2 (orientation 64): animation 100 + 8 + 2, on the second frame of its 4 frames
const WALKER = { baseAnim: 100, currentAnim: 110, currentFrame: 609, orientation: 64 };

describe("directionIndex", () => {
  it("splits the full turn of 256 into 8 directions of 32, each centred on a multiple of 32", () => {
    assert.deepEqual([0, 15, 16, 47, 48, 64, 128, 192, 239, 240, 255].map(directionIndex), [0, 0, 1, 1, 2, 2, 4, 6, 7, 0, 0]);
  });
});

describe("planPedestrianPicture", () => {
  it("moves the animation by the change of direction and keeps the step inside the animation", () => {
    assert.deepEqual(planPedestrianPicture(WALKER, 192, ANIMATION), { currentAnim: 114, currentFrame: 625 });
    assert.deepEqual(planPedestrianPicture(WALKER, 0, ANIMATION), { currentAnim: 108, currentFrame: 601 });
  });

  it("gives the single frame of the new direction to a pedestrian that stands still", () => {
    const standing = { baseAnim: 100, currentAnim: 100, currentFrame: 500, orientation: 250 };

    assert.deepEqual(planPedestrianPicture(standing, 100, ANIMATION), { currentAnim: 103, currentFrame: 503 });
  });

  it("keeps the picture for a turn inside one direction", () => {
    assert.deepEqual(planPedestrianPicture(WALKER, 70, ANIMATION), { currentAnim: 110, currentFrame: 609 });
  });

  it("has no plan when the animation is not the base animation plus a known state plus the direction", () => {
    assert.equal(planPedestrianPicture({ ...WALKER, currentAnim: 306 }, 192, ANIMATION), null);
    assert.equal(planPedestrianPicture({ ...WALKER, orientation: 128 }, 192, ANIMATION), null);
    assert.equal(planPedestrianPicture({ ...WALKER, currentAnim: 142, orientation: 64 }, 192, ANIMATION), null);
  });

  it("has no plan for a state that no pedestrian of the game files has, even when its animations exist", () => {
    const animation = buildAnimation();

    // The animations 140 to 147 are the base animation plus 40 plus the direction, with the single frames 700 to 707
    for (let direction = 0; direction < 8; direction++) {
      animation.anims[140 + direction] = 700 + direction;
      animation.frames[700 + direction] = { next: 700 + direction };
    }

    assert.equal(planPedestrianPicture({ baseAnim: 100, currentAnim: 142, currentFrame: 702, orientation: 64 }, 192, animation), null);
  });

  it("has no plan when the frame is not a frame of the animation, or with an orientation above 255", () => {
    assert.equal(planPedestrianPicture({ ...WALKER, currentFrame: 500 }, 192, ANIMATION), null);
    assert.equal(planPedestrianPicture({ ...WALKER, orientation: 64842 }, 192, ANIMATION), null);
  });

  it("has no plan without the animation tables", () => {
    assert.equal(planPedestrianPicture(WALKER, 192, null), null);
  });
});

describe("listDirectionFrames", () => {
  it("lists the frame of each of the 8 directions of a pedestrian", () => {
    assert.deepEqual(listDirectionFrames({ kind: "pedestrian", ...WALKER }, ANIMATION), [601, 605, 609, 613, 617, 621, 625, 629]);
  });

  it("lists nothing for a pedestrian with no plan and for a weapon", () => {
    assert.deepEqual(listDirectionFrames({ kind: "pedestrian", ...WALKER, currentAnim: 306 }, ANIMATION), []);
    assert.deepEqual(listDirectionFrames({ kind: "weapon", ...WALKER }, ANIMATION), []);
  });

  it("lists the frame of each of the 4 directions of a vehicle: its own frame, and the first frame of each other animation", () => {
    assert.deepEqual(listDirectionFrames(CAR, VEHICLE_ANIMATION), [2001, 2010, 2020, 2030]);
  });

  it("lists the first frame of each of the 2 pictures of a door, and one frame for a tree", () => {
    assert.deepEqual(listDirectionFrames(DOOR, VEHICLE_ANIMATION), [3000, 3010]);
    assert.deepEqual(listDirectionFrames({ ...DOOR, subtype: 22, baseAnim: 0 }, VEHICLE_ANIMATION), [3100]);
  });

  it("lists nothing for an object with no rule", () => {
    assert.deepEqual(listDirectionFrames({ ...DOOR, subtype: 17 }, VEHICLE_ANIMATION), []);
  });
});

const VEHICLE_ANIMATION = addRuleAnimations({ anims: [], frames: [] });
const CAR = { kind: "vehicle", subtype: 13, baseAnim: 0, currentAnim: 446, currentFrame: 2001, orientation: 0 };
const DOOR = { kind: "object", subtype: 12, baseAnim: 1077, currentAnim: 1077, currentFrame: 3000, orientation: 0 };

describe("planEntityPicture", () => {
  it("gives a vehicle the animation of the rule and the first frame of that animation", () => {
    assert.deepEqual(planEntityPicture(CAR, 64, VEHICLE_ANIMATION), { currentAnim: 448, currentFrame: 2010 });
    assert.deepEqual(planEntityPicture(CAR, 192, VEHICLE_ANIMATION), { currentAnim: 452, currentFrame: 2030 });
  });

  it("keeps the frame when the animation stays, like the game", () => {
    assert.deepEqual(planEntityPicture(CAR, 10, VEHICLE_ANIMATION), { currentAnim: 446, currentFrame: 2001 });
  });

  it("gives the animation of the rule to a vehicle whose animation is not the one of the rule", () => {
    assert.deepEqual(planEntityPicture({ ...CAR, currentAnim: 999, currentFrame: 7 }, 0, VEHICLE_ANIMATION), { currentAnim: 446, currentFrame: 2000 });
  });

  it("gives an object the picture of the rule", () => {
    assert.deepEqual(planEntityPicture(DOOR, 64, VEHICLE_ANIMATION), { currentAnim: 1078, currentFrame: 3010 });
    assert.deepEqual(planEntityPicture(DOOR, 128, VEHICLE_ANIMATION), { currentAnim: 1077, currentFrame: 3000 });
  });

  it("has no plan for a subtype with no rule, for an animation that the tables do not hold and without the tables", () => {
    assert.equal(planEntityPicture({ ...CAR, subtype: 21 }, 64, VEHICLE_ANIMATION), null);
    assert.equal(planEntityPicture({ ...CAR, subtype: 36 }, 64, VEHICLE_ANIMATION), null);
    assert.equal(planEntityPicture(CAR, 64, null), null);
    assert.equal(planEntityPicture({ kind: "weapon", subtype: 2, baseAnim: 0, currentAnim: 368, currentFrame: 1, orientation: 0 }, 64, VEHICLE_ANIMATION), null);
  });

  it("uses the rule of the pedestrians for a pedestrian", () => {
    assert.deepEqual(planEntityPicture({ kind: "pedestrian", ...WALKER }, 192, ANIMATION), { currentAnim: 114, currentFrame: 625 });
  });
});
