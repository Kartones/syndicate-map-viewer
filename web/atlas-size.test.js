import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { assertAtlasFits } from "./atlas-size.js";

describe("assertAtlasFits", () => {
  it("accepts an atlas up to the texture limit of the device", () => {
    assert.doesNotThrow(() => assertAtlasFits({ width: 1024, height: 8192 }, 8192));
    assert.doesNotThrow(() => assertAtlasFits({ width: 0, height: 0 }, 8192));
  });

  it("raises an error with the two sizes when one side is larger than the limit", () => {
    const expected = {
      message: "This level is too large for the device: it needs a texture of 1024 x 8193 pixels, and the limit is 8192.",
    };

    assert.throws(() => assertAtlasFits({ width: 1024, height: 8193 }, 8192), expected);
    assert.throws(() => assertAtlasFits({ width: 8193, height: 1 }, 8192), /8193 x 1 pixels/);
  });
});
