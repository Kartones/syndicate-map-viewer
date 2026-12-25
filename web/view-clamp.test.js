import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { clampViewToMap } from "./view-clamp.js";

/*
  The top faces of level 0 of this map are a diamond with the corners (160, 0) top, (288, -64) right,
  (160, -128) bottom and (32, -64) left. The highest level is 32 higher and the foot of the ground tiles is 16 lower.
*/
const MAP = { xSize: 4, ySize: 3, zSize: 4 };

const clamp = (x, y) => {
  const view = clampViewToMap({ x, y, zoom: 2 }, MAP);

  assert.equal(view.zoom, 2);

  return [view.x, view.y];
};

describe("clampViewToMap", () => {
  it("keeps a view with its centre on the map", () => {
    assert.deepEqual(clamp(160, -64), [160, -64]);
    assert.deepEqual(clamp(100.5, -40.25), [100.5, -40.25]);
  });

  it("keeps a view with its centre on the highest level or on the foot of the ground tiles", () => {
    assert.deepEqual(clamp(160, 32), [160, 32]);
    assert.deepEqual(clamp(160, -144), [160, -144]);
  });

  it("moves a centre outside the map to the nearest corner of the map", () => {
    assert.deepEqual(clamp(160, 5000), [160, 32]);
    assert.deepEqual(clamp(160, -5000), [160, -144]);
  });

  it("does not leave the centre in an empty corner of the rectangle around the diamond", () => {
    assert.deepEqual(clamp(32, -144), [96, -112]);
  });

  it("gives a finite view for a huge position", () => {
    const view = clampViewToMap({ x: 1e300, y: -1e300, zoom: 1 }, MAP);

    assert.ok(view.x >= 32 && view.x <= 288);
    assert.ok(view.y >= -144 && view.y <= 32);
  });
});
