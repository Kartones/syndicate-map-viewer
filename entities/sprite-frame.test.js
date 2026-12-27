import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { composeFrame } from "./sprite-frame.js";

const TRANSPARENT = ".";
const UNUSED = {};

// One 8x2 sprite: row 0 has color 1 on pixels 0-3 and the rest transparent, row 1 is color 2
const DAT_CONTENTS = new Uint8Array([
  0, 0,
  0b00001111, 0b11110000, 0, 0, 0,
  0b00000000, 0, 0b11111111, 0, 0,
]);
const TAB_ENTRIES = [{ offset: 0, width: 0, height: 0 }, { offset: 2, width: 8, height: 2 }];

const buildSpriteData = (frames, elements) => ({
  frames,
  elements,
  tabEntries: TAB_ENTRIES,
  datContents: DAT_CONTENTS,
});

const toRows = ({ width, height, pixels }) =>
  Array.from({ length: height }, (_, y) =>
    pixels
      .slice(y * width, (y + 1) * width)
      .map((pixel) => (pixel.transparent ? TRANSPARENT : pixel.color))
      .join("")
  );

const TWO_ELEMENTS = [
  UNUSED,
  { spriteTabIndex: 1, xOffset: -4, yOffset: -10, flipped: false, next: 2 },
  { spriteTabIndex: 1, xOffset: -2, yOffset: -9, flipped: true, next: 0 },
];

describe("composeFrame", () => {
  it("draws the elements in chain order, relative to the smallest offsets, with horizontal flip", () => {
    const frames = [UNUSED, { first: 1, width: 10, height: 3, flags: 0, next: 0 }];

    const composed = composeFrame(1, buildSpriteData(frames, TWO_ELEMENTS));

    assert.deepEqual(toRows(composed), ["1111......", "2222221111", "..22222222"]);
  });

  it("returns the anchor offset of the canvas top-left", () => {
    const frames = [UNUSED, { first: 1, width: 10, height: 3, flags: 0, next: 0 }];

    const { width, height, originX, originY } = composeFrame(1, buildSpriteData(frames, TWO_ELEMENTS));

    assert.deepEqual({ width, height, originX, originY }, { width: 10, height: 3, originX: -4, originY: -10 });
  });

  it("clips pixels outside the frame size", () => {
    const frames = [UNUSED, { first: 1, width: 9, height: 2, flags: 0, next: 0 }];

    const composed = composeFrame(1, buildSpriteData(frames, TWO_ELEMENTS));

    assert.deepEqual(toRows(composed), ["1111.....", "222222111"]);
  });

  it("skips elements whose sprite has no size", () => {
    const frames = [UNUSED, { first: 1, width: 8, height: 2, flags: 0, next: 0 }];
    const elements = [
      UNUSED,
      { spriteTabIndex: 0, xOffset: -50, yOffset: -50, flipped: false, next: 2 },
      { spriteTabIndex: 1, xOffset: -50, yOffset: -50, flipped: false, next: 0 },
    ];

    assert.deepEqual(toRows(composeFrame(1, buildSpriteData(frames, elements))), ["1111....", "22222222"]);
  });

  it("counts an element without sprite size for the origin", () => {
    const frames = [UNUSED, { first: 1, width: 12, height: 3, flags: 0, next: 0 }];
    const elements = [
      UNUSED,
      { spriteTabIndex: 0, xOffset: -10, yOffset: -5, flipped: false, next: 2 },
      { spriteTabIndex: 1, xOffset: -6, yOffset: -4, flipped: false, next: 0 },
    ];

    const composed = composeFrame(1, buildSpriteData(frames, elements));

    assert.deepEqual([composed.originX, composed.originY], [-10, -5]);
    assert.deepEqual(toRows(composed), ["............", "....1111....", "....22222222"]);
  });

  it("ends on an element chain that points past the element array", () => {
    const frames = [UNUSED, { first: 1, width: 8, height: 2, flags: 0, next: 0 }];
    const elements = [UNUSED, { spriteTabIndex: 1, xOffset: 0, yOffset: 0, flipped: false, next: 500 }];

    assert.deepEqual(toRows(composeFrame(1, buildSpriteData(frames, elements))), ["1111....", "22222222"]);
  });

  it("returns an empty frame for a missing frame index", () => {
    const composed = composeFrame(7, buildSpriteData([UNUSED], [UNUSED]));

    assert.deepEqual(composed, { width: 0, height: 0, originX: 0, originY: 0, pixels: [] });
  });

  it("ends on an element chain that loops", () => {
    const frames = [UNUSED, { first: 1, width: 8, height: 2, flags: 0, next: 0 }];
    const elements = [UNUSED, { spriteTabIndex: 1, xOffset: 0, yOffset: 0, flipped: false, next: 1 }];

    assert.deepEqual(toRows(composeFrame(1, buildSpriteData(frames, elements))), ["1111....", "22222222"]);
  });
});
