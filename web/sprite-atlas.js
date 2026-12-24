import { BYTES_PER_TEXEL, SPRITE_ATLAS_MAX_WIDTH } from "./constants.js";

const byHeightDescending = (a, b) => b.size.height - a.size.height;

const startsNewShelf = (shelf, size, maxWidth) => shelf.x > 0 && shelf.x + size.width > maxWidth;

/*
  Shelf packer: sizes go left to right on a shelf, tallest first, and a new shelf starts below when the next size
  does not fit in maxWidth. Returns the rects in the order of the input sizes.
*/
export const packRects = (sizes, maxWidth) => {
  const rects = new Array(sizes.length);
  const shelf = { x: 0, y: 0, height: 0 };
  let width = 0;

  const sorted = sizes.map((size, index) => ({ size, index })).sort(byHeightDescending);

  sorted.forEach(({ size, index }) => {
    if (startsNewShelf(shelf, size, maxWidth)) {
      shelf.y += shelf.height;
      shelf.x = 0;
      shelf.height = 0;
    }

    rects[index] = { x: shelf.x, y: shelf.y, width: size.width, height: size.height };
    shelf.x += size.width;
    shelf.height = Math.max(shelf.height, size.height);
    width = Math.max(width, shelf.x);
  });

  return { width, height: shelf.y + shelf.height, rects };
};

/*
  composedFrames: Map of frame index -> composed frame. The layout does not depend on the palette.
*/
export const layoutSpriteAtlas = (composedFrames) => {
  const frameIndexes = [...composedFrames.keys()];
  const { width, height, rects } = packRects([...composedFrames.values()], SPRITE_ATLAS_MAX_WIDTH);

  return {
    width,
    height,
    rects: new Map(frameIndexes.map((frameIndex, index) => [frameIndex, rects[index]])),
  };
};

const writeColor = (data, texelIndex, rgba) => {
  const start = texelIndex * BYTES_PER_TEXEL;

  data[start] = rgba >>> 24;
  data[start + 1] = (rgba >>> 16) & 0xff;
  data[start + 2] = (rgba >>> 8) & 0xff;
  data[start + 3] = rgba & 0xff;
};

const paintFrame = (data, atlasWidth, rect, frame, palette) => {
  frame.pixels.forEach((pixel, pixelIndex) => {
    if (pixel.transparent) {
      return;
    }

    const x = rect.x + (pixelIndex % frame.width);
    const y = rect.y + Math.floor(pixelIndex / frame.width);

    writeColor(data, y * atlasWidth + x, palette[pixel.color]);
  });
};

export const paintSpriteAtlas = (layout, composedFrames, palette) => {
  const data = new Uint8Array(layout.width * layout.height * BYTES_PER_TEXEL);

  composedFrames.forEach((frame, frameIndex) =>
    paintFrame(data, layout.width, layout.rects.get(frameIndex), frame, palette)
  );

  return { data, width: layout.width, height: layout.height };
};
