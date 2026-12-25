import { assert } from "../utils/assert.js";

const PALETTE_NUM_COLORS = 256;
const COMPONENTS_PER_COLOR = 3;
const PALETTE_FILE_SIZE = PALETTE_NUM_COLORS * COMPONENTS_PER_COLOR;
const COMPONENT_SCALE = 4;
const MAX_COMPONENT = 255;
const OPAQUE_ALPHA = 255;

const isComponent = (value) => value >= 0 && value <= MAX_COMPONENT;

export const rgbaToInt = (red, green, blue, alpha) => {
  assert(
    [red, green, blue, alpha].every(isComponent),
    `Expected r, g, b and a between 0 and ${MAX_COMPONENT}, got ${red}, ${green}, ${blue}, ${alpha}`
  );

  return ((red << 24) | (green << 16) | (blue << 8) | alpha) >>> 0;
};

/*
  Palette files contain 256 colors, each with a red, green, and blue 1-byte component.
  Note that in missions the game uses 16 colors only.
  Values for each component are [0, 63]
*/
export const parsePalette = (bytes, numColors) => {
  assert(
    bytes.length === PALETTE_FILE_SIZE,
    `Expected 256*3=${PALETTE_FILE_SIZE} color component bytes, got ${bytes.length}`
  );

  const palette = new Array(numColors);

  for (let color = 0; color < numColors; color++) {
    // we scale values from [0, 63] to [0, 255]
    const red = bytes[color * COMPONENTS_PER_COLOR] * COMPONENT_SCALE;
    const green = bytes[color * COMPONENTS_PER_COLOR + 1] * COMPONENT_SCALE;
    const blue = bytes[color * COMPONENTS_PER_COLOR + 2] * COMPONENT_SCALE;

    // RGBA hex value
    palette[color] = rgbaToInt(red, green, blue, OPAQUE_ALPHA);
  }

  return palette;
};
