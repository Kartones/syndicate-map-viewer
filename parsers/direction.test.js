import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildAnimation } from "../test-support/animation.js";
import { directionIndex, listDirectionFrames, planPedestrianPicture } from "./direction.js";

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

  it("lists nothing for a pedestrian with no plan and for the other kinds", () => {
    assert.deepEqual(listDirectionFrames({ kind: "pedestrian", ...WALKER, currentAnim: 306 }, ANIMATION), []);
    assert.deepEqual(listDirectionFrames({ kind: "vehicle", ...WALKER }, ANIMATION), []);
  });
});
