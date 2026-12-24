import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { composeEntityFrames, listPlacedEntities } from "./level-entities.js";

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
