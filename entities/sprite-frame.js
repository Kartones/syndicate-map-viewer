import { Pixel } from "./pixel.js";
import { readSprite } from "./sprite.js";

const END_OF_CHAIN = 0;
const TRANSPARENT_PIXEL = Pixel.fromIndex(0, true);
const EMPTY_FRAME = Object.freeze({ width: 0, height: 0, originX: 0, originY: 0, pixels: Object.freeze([]) });

const collectElements = (firstElementIndex, elements) => {
  const visited = new Set();
  const chain = [];
  let index = firstElementIndex;

  while (index !== END_OF_CHAIN && !visited.has(index) && elements[index]) {
    visited.add(index);
    chain.push(elements[index]);
    index = elements[index].next;
  }

  return chain;
};

// Element offsets are relative to an anchor point, not the canvas top-left.
// Shifting by (minX, minY) maps that anchor to canvas (0, 0).
const computeOrigin = (chain) => {
  if (chain.length === 0) {
    return { originX: 0, originY: 0 };
  }

  return {
    originX: Math.min(...chain.map((element) => element.xOffset)),
    originY: Math.min(...chain.map((element) => element.yOffset)),
  };
};

const drawElement = (canvas, element, tabEntry, datContents) => {
  const spritePixels = readSprite(tabEntry, datContents);
  const left = element.xOffset - canvas.originX;
  const top = element.yOffset - canvas.originY;

  spritePixels.forEach((pixel, pixelIndex) => {
    const spriteX = pixelIndex % tabEntry.width;
    const x = left + (element.flipped ? tabEntry.width - 1 - spriteX : spriteX);
    const y = top + Math.floor(pixelIndex / tabEntry.width);
    const isInside = x >= 0 && x < canvas.width && y >= 0 && y < canvas.height;

    if (!pixel.transparent && isInside) {
      canvas.pixels[y * canvas.width + x] = pixel;
    }
  });
};

/*
  Composes a frame of HFRA-0.ANI from its chain of elements (HELE-0.ANI) and their sprites (HSPR-0).
  pixels are Pixel entities (palette index + transparency), left-right, top-bottom.
  (originX, originY) is the position of the canvas top-left relative to the anchor point of the frame.
*/
export const composeFrame = (frameIndex, { frames, elements, tabEntries, datContents }) => {
  const frame = frames[frameIndex];

  if (!frame || !frame.width || !frame.height) {
    return EMPTY_FRAME;
  }

  const chain = collectElements(frame.first, elements);
  const canvas = {
    width: frame.width,
    height: frame.height,
    ...computeOrigin(chain),
    pixels: new Array(frame.width * frame.height).fill(TRANSPARENT_PIXEL),
  };

  chain.forEach((element) => {
    const tabEntry = tabEntries[element.spriteTabIndex];

    if (tabEntry && tabEntry.width > 0 && tabEntry.height > 0) {
      drawElement(canvas, element, tabEntry, datContents);
    }
  });

  return canvas;
};
