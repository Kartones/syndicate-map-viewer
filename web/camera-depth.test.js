import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { toCameraDepth } from "./camera-depth.js";

describe("toCameraDepth", () => {
  it("puts the nearest and the farthest quad of all layers between the near and the far plane", () => {
    const { z, near, far } = toCameraDepth([384.5, 0, 402.75]);

    assert.ok(z - near > 402.75);
    assert.ok(z - far < 0);
  });

  it("gives a valid range when no layer has a quad", () => {
    assert.deepEqual(toCameraDepth([0, 0]), { z: 1, near: 0.5, far: 2 });
  });
});
