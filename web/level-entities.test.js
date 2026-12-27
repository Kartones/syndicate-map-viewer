import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { composeEntityFrames, listPlacedEntities, toAnimation } from "./level-entities.js";

const UNUSED = {};

// Frame 1 is an 8x1 sprite, frame 2 has no size, frame 3 reuses the sprite
const SPRITE_DATA = {
  frames: [
    UNUSED,
    { first: 1, width: 8, height: 1, flags: 0, next: 0 },
    { first: 1, width: 0, height: 0, flags: 0, next: 0 },
    { first: 1, width: 4, height: 1, flags: 0, next: 0 },
  ],
  elements: [UNUSED, { spriteTabIndex: 0, xOffset: -3, yOffset: -1, flipped: false, next: 0 }],
  tabEntries: [{ offset: 0, width: 8, height: 1 }],
  datContents: new Uint8Array([0, 0xff, 0, 0, 0]),
};

describe("listPlacedEntities", () => {
  it("lists every kind and leaves out the weapons carried by a pedestrian", () => {
    const game = {
      mapNumber: 1,
      pedestrians: [{ kind: "pedestrian", index: 0 }],
      vehicles: [{ kind: "vehicle", index: 0 }],
      objects: [{ kind: "object", index: 4 }],
      weapons: [
        { kind: "weapon", index: 0, ownerOffset: 1106 },
        { kind: "weapon", index: 1, ownerOffset: 0 },
      ],
    };

    const placed = listPlacedEntities(game).map(({ kind, index }) => `${kind}#${index}`);

    assert.deepEqual(placed, ["pedestrian#0", "vehicle#0", "object#4", "weapon#1"]);
  });
});

describe("composeEntityFrames", () => {
  it("composes each distinct frame once and leaves out frames without size", () => {
    const entities = [{ currentFrame: 3 }, { currentFrame: 1 }, { currentFrame: 2 }, { currentFrame: 3 }, { currentFrame: 999 }];

    const frames = composeEntityFrames(entities, SPRITE_DATA);

    assert.deepEqual([...frames.keys()], [3, 1]);
    assert.deepEqual([frames.get(1).width, frames.get(1).originX, frames.get(1).originY], [8, -3, -1]);
    assert.equal(frames.get(3).pixels.length, 4);
  });
});

describe("composeEntityFrames with the animation tables", () => {
  // The animations 10 to 17 stand still in the 8 directions, with the single frames 1 to 8 of 8 x 1 pixels
  const frames = [UNUSED, ...Array.from({ length: 8 }, (_, direction) => ({ first: 1, width: 8, height: 1, flags: 0, next: direction + 1 }))];
  const anims = [...new Array(10).fill(0), 1, 2, 3, 4, 5, 6, 7, 8];
  const spriteData = { ...SPRITE_DATA, frames, anims };
  const pedestrian = { kind: "pedestrian", baseAnim: 10, currentAnim: 12, currentFrame: 3, orientation: 64 };

  it("also composes the frame of each direction that a pedestrian can turn to", () => {
    const composed = composeEntityFrames([pedestrian], spriteData);

    assert.deepEqual([...composed.keys()].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("composes only the current frame of a vehicle", () => {
    const composed = composeEntityFrames([{ ...pedestrian, kind: "vehicle" }], spriteData);

    assert.deepEqual([...composed.keys()], [3]);
  });
});

describe("composeEntityFrames with the frames of the animations", () => {
  // The frames 1, 2 and 3 are a loop of 8 x 1 pixels. The frame 4 stands still.
  const frames = [UNUSED, ...[2, 3, 1, 4].map((next) => ({ first: 1, width: 8, height: 1, flags: 0, next }))];
  const spriteData = { ...SPRITE_DATA, frames };

  it("also composes each frame of the loop of the current frame, so that the viewer can play it", () => {
    assert.deepEqual([...composeEntityFrames([{ kind: "vehicle", currentFrame: 2 }], spriteData).keys()].sort(), [1, 2, 3]);
    assert.deepEqual([...composeEntityFrames([{ kind: "object", currentFrame: 4 }], spriteData).keys()], [4]);
  });
});

describe("toAnimation", () => {
  it("gives the first frame of each animation and the frames, or null when the sprite data has no animation list", () => {
    assert.deepEqual(toAnimation({ anims: [0, 4], frames: [{ next: 0 }] }), { anims: [0, 4], frames: [{ next: 0 }] });
    assert.equal(toAnimation(SPRITE_DATA), null);
  });
});
