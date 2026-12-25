import { BYTES_PER_TEXEL } from "./constants.js";

/*
  Writes the colour 0xRRGGBBAA to a texel of the RGBA data of an atlas
*/
export const writeColor = (data, texelIndex, rgba) => {
  const start = texelIndex * BYTES_PER_TEXEL;

  data[start] = rgba >>> 24;
  data[start + 1] = (rgba >>> 16) & 0xff;
  data[start + 2] = (rgba >>> 8) & 0xff;
  data[start + 3] = rgba & 0xff;
};
