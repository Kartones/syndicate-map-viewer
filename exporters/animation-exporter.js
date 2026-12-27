import { mkdirSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

import { Jimp } from "jimp";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;

import {
  DATA_FOLDER,
  ANIMATIONS_OUTPUT_FOLDER,
  GIF_FRAME_DELAY_MS,
} from "../constants.js";
import { readPalette } from "../readers/palette-reader.js";
import { readSpriteDat, readSpriteTab } from "../readers/sprite-reader.js";
import { readSpriteAnims, readSpriteFrames, readSpriteElements } from "../readers/ani-reader.js";
import { composeFrame } from "../entities/sprite-frame.js";

// ---- load data ----------------------------------------------------------------

const paletteFile = readdirSync(DATA_FOLDER)
  .filter((f) => f.startsWith("HPAL") && f.endsWith(".DAT"))
  .sort()[0];

if (!paletteFile) {
  throw new Error("No HPAL*.DAT palette file found in data/");
}

const palette  = readPalette(paletteFile);
const datContents = readSpriteDat("HSPR-0.DAT");
const tabEntries  = readSpriteTab("HSPR-0.TAB");
const anims       = readSpriteAnims   ("HSTA-0.ANI");
const frames      = readSpriteFrames  ("HFRA-0.ANI");
const elements    = readSpriteElements("HELE-0.ANI");

console.log(`Loaded: ${anims.length} animations, ${frames.length} frames, ${elements.length} elements, ${tabEntries.length} sprites`);

// ---- helpers ------------------------------------------------------------------

const collectAnimFrames = (firstFrameIdx) => {
  const visited = new Set();
  const result = [];
  let idx = firstFrameIdx;

  while (idx !== 0 && !visited.has(idx)) {
    visited.add(idx);
    const frame = frames[idx];
    if (!frame || frame.width === 0 || frame.height === 0) break;
    result.push({ idx, frame });
    idx = frame.next;
  }

  return result;
};

const spriteData = { frames, elements, tabEntries, datContents };

const compositeFrame = (frameIdx, palette) => {
  const { width, height, pixels } = composeFrame(frameIdx, spriteData);
  const image = new Jimp({ width, height, color: 0x00000000 });

  pixels.forEach((pixel, pixelIdx) => {
    if (!pixel.transparent) {
      image.setPixelColor(palette[pixel.color], pixelIdx % width, Math.floor(pixelIdx / width));
    }
  });

  return image;
};

// ---- export -------------------------------------------------------------------

let exportedAnims = 0;
let skippedAnims  = 0;

for (let animId = 0; animId < anims.length; animId++) {
  const animFrames = collectAnimFrames(anims[animId]);

  if (animFrames.length === 0) {
    skippedAnims++;
    continue;
  }

  const animFolder = join(ANIMATIONS_OUTPUT_FOLDER, `anim-${String(animId).padStart(4, "0")}`);
  mkdirSync(animFolder, { recursive: true });

  const composited = animFrames.map(({ idx }) => compositeFrame(idx, palette));

  await Promise.all(
    composited.map((image, frameNum) => {
      const outputPath = join(animFolder, `frame-${String(frameNum).padStart(3, "0")}.png`);
      return image.write(outputPath);
    })
  );

  // Build animated GIF from composited frames
  const { width, height } = animFrames[0].frame;
  const gif = GIFEncoder();
  for (const image of composited) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const color = image.getPixelColor(x, y);
        const i = (y * width + x) * 4;
        rgba[i]     = (color >>> 24) & 0xff;
        rgba[i + 1] = (color >>> 16) & 0xff;
        rgba[i + 2] = (color >>> 8)  & 0xff;
        rgba[i + 3] =  color         & 0xff;
      }
    }
    const gifPalette = quantize(rgba, 256, { format: "rgba4444", oneBitAlpha: true });
    const index = applyPalette(rgba, gifPalette, "rgba4444");
    gif.writeFrame(index, width, height, {
      palette: gifPalette,
      delay: GIF_FRAME_DELAY_MS,
      transparent: true,
      transparentIndex: 0,
      repeat: 0,
    });
  }
  gif.finish();
  writeFileSync(join(animFolder, "anim.gif"), gif.bytes());

  exportedAnims++;
}

console.log(`Done. Exported ${exportedAnims} animations, skipped ${skippedAnims} empty.`);
