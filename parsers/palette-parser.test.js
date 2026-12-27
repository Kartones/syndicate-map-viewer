import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parsePalette, rgbaToInt } from "./palette-parser.js";

const PALETTE_FILE_SIZE = 768;

const buildPaletteBytes = (leadingComponents) => {
  const bytes = new Uint8Array(PALETTE_FILE_SIZE);
  bytes.set(leadingComponents);

  return bytes;
};

describe("rgbaToInt", () => {
  it("packs the components as 0xRRGGBBAA", () => {
    assert.equal(rgbaToInt(0x12, 0x34, 0x56, 0x78), 0x12345678);
  });

  it("returns an unsigned value when red uses the highest bit", () => {
    assert.equal(rgbaToInt(252, 0, 4, 255), 0xfc0004ff);
  });

  it("rejects components outside [0, 255]", () => {
    assert.throws(() => rgbaToInt(256, 0, 0, 255), /between 0 and 255/);
  });
});

describe("parsePalette", () => {
  it("scales components from [0, 63] to [0, 255] and sets full alpha", () => {
    const bytes = buildPaletteBytes([0, 0, 0, 63, 32, 1, 10, 20, 30]);

    assert.deepEqual(parsePalette(bytes, 3), [
      0x000000ff,
      0xfc8004ff,
      0x285078ff,
    ]);
  });

  it("returns only the requested number of colors", () => {
    const bytes = buildPaletteBytes([]);

    assert.equal(parsePalette(bytes, 16).length, 16);
    assert.equal(parsePalette(bytes, 256).length, 256);
  });

  it("rejects files that do not hold 256 colors", () => {
    assert.throws(() => parsePalette(new Uint8Array(767), 16), /768/);
  });
});
