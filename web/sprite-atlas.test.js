import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Pixel } from "../entities/pixel.js";
import { layoutSpriteAtlas, packRects, paintSpriteAtlas } from "./sprite-atlas.js";

const BYTES_PER_TEXEL = 4;
const PALETTE = [0x000000ff, 0x112233ff, 0xfc8004ff];
const TRANSPARENT = Pixel.fromIndex(0, true);

const buildFrame = (width, height, color) => ({
  width,
  height,
  originX: 0,
  originY: 0,
  pixels: new Array(width * height).fill(Pixel.fromIndex(color, false)),
});

const texelAt = (atlas, x, y) => {
  const start = (y * atlas.width + x) * BYTES_PER_TEXEL;

  return [...atlas.data.slice(start, start + BYTES_PER_TEXEL)];
};

const overlap = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("packRects", () => {
  it("fills shelves from the tallest size down and returns the rects in input order", () => {
    const sizes = [
      { width: 10, height: 5 },
      { width: 6, height: 8 },
      { width: 7, height: 8 },
      { width: 4, height: 2 },
    ];

    assert.deepEqual(packRects(sizes, 14), {
      width: 14,
      height: 13,
      rects: [
        { x: 0, y: 8, width: 10, height: 5 },
        { x: 0, y: 0, width: 6, height: 8 },
        { x: 6, y: 0, width: 7, height: 8 },
        { x: 10, y: 8, width: 4, height: 2 },
      ],
    });
  });

  it("never overlaps rects and keeps them inside the atlas", () => {
    const sizes = Array.from({ length: 60 }, (_, index) => ({
      width: 1 + ((index * 37) % 23),
      height: 1 + ((index * 53) % 17),
    }));

    const { width, height, rects } = packRects(sizes, 64);
    const overlappingPairs = rects.flatMap((rect, index) => rects.slice(index + 1).filter((other) => overlap(rect, other)));

    assert.equal(overlappingPairs.length, 0);
    assert.ok(rects.every((rect) => rect.x + rect.width <= width && rect.y + rect.height <= height));
    assert.ok(width <= 64);
  });

  it("grows the atlas for a size wider than the shelf", () => {
    const { width, rects } = packRects([{ width: 3, height: 3 }, { width: 20, height: 2 }], 8);

    assert.equal(width, 20);
    assert.equal(overlap(rects[0], rects[1]), false);
  });

  it("returns an empty atlas for no sizes", () => {
    assert.deepEqual(packRects([], 64), { width: 0, height: 0, rects: [] });
  });
});

describe("layoutSpriteAtlas", () => {
  it("gives every frame index a rect of the frame size", () => {
    const frames = new Map([[382, buildFrame(21, 29, 1)], [1683, buildFrame(81, 49, 2)]]);

    const layout = layoutSpriteAtlas(frames);

    assert.deepEqual([...layout.rects.keys()], [382, 1683]);
    assert.deepEqual(layout.rects.get(1683), { x: 0, y: 0, width: 81, height: 49 });
    assert.deepEqual(layout.rects.get(382), { x: 81, y: 0, width: 21, height: 29 });
    assert.deepEqual([layout.width, layout.height], [102, 49]);
  });
});

describe("paintSpriteAtlas", () => {
  it("paints each frame at its rect with the palette colors and leaves the rest transparent", () => {
    const smallFrame = buildFrame(2, 1, 1);
    smallFrame.pixels[1] = TRANSPARENT;
    const frames = new Map([[5, smallFrame], [9, buildFrame(3, 2, 2)]]);
    const layout = layoutSpriteAtlas(frames);

    const atlas = paintSpriteAtlas(layout, frames, PALETTE);

    assert.deepEqual([atlas.width, atlas.height, atlas.data.length], [5, 2, 5 * 2 * BYTES_PER_TEXEL]);
    assert.deepEqual(texelAt(atlas, 0, 0), [0xfc, 0x80, 0x04, 0xff]);
    assert.deepEqual(texelAt(atlas, 2, 1), [0xfc, 0x80, 0x04, 0xff]);
    assert.deepEqual(texelAt(atlas, 3, 0), [0x11, 0x22, 0x33, 0xff]);
    assert.deepEqual(texelAt(atlas, 4, 0), [0, 0, 0, 0]);
    assert.deepEqual(texelAt(atlas, 3, 1), [0, 0, 0, 0]);
  });
});
