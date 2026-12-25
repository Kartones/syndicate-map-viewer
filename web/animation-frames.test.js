import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { frameAtTick, isAnimated, listLoopFrames } from "./animation-frames.js";

// The frames 10 to 13 are a loop. The frame 20 leads into it at 12. The frame 30 stands still. The frame 40 ends at a frame that is not in the file.
const FRAMES = [];
FRAMES[10] = { next: 11 };
FRAMES[11] = { next: 12 };
FRAMES[12] = { next: 13 };
FRAMES[13] = { next: 10 };
FRAMES[20] = { next: 12 };
FRAMES[30] = { next: 30 };
FRAMES[40] = { next: 9999 };

describe("listLoopFrames", () => {
  it("follows the next frame from the start until a frame comes again", () => {
    assert.deepEqual(listLoopFrames(FRAMES, 11), { frames: [11, 12, 13, 10], loopStart: 0 });
  });

  it("names where the loop starts when the first frame is not in the loop", () => {
    assert.deepEqual(listLoopFrames(FRAMES, 20), { frames: [20, 12, 13, 10, 11], loopStart: 1 });
  });

  it("is one frame for a frame that stands still, and stops at a frame that is not in the file", () => {
    assert.deepEqual(listLoopFrames(FRAMES, 30), { frames: [30], loopStart: 0 });
    assert.deepEqual(listLoopFrames(FRAMES, 40), { frames: [40], loopStart: 0 });
    assert.deepEqual(listLoopFrames(FRAMES, 9999), { frames: [9999], loopStart: 0 });
  });
});

describe("frameAtTick", () => {
  it("is the start frame at tick 0 and goes around the loop", () => {
    const loop = listLoopFrames(FRAMES, 11);

    assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((tick) => frameAtTick(loop, tick)), [11, 12, 13, 10, 11, 12, 12]);
  });

  it("does not come back to a first frame that is not in the loop", () => {
    const loop = listLoopFrames(FRAMES, 20);

    assert.deepEqual([0, 1, 4, 5, 6, 8, 9].map((tick) => frameAtTick(loop, tick)), [20, 12, 11, 12, 13, 11, 12]);
  });
});

describe("isAnimated", () => {
  it("is true for a loop with more than one frame", () => {
    assert.equal(isAnimated({ frames: [4, 5], loopStart: 0 }), true);
    assert.equal(isAnimated({ frames: [4], loopStart: 0 }), false);
  });
});
