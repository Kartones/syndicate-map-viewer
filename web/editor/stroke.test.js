import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { strokePoints } from "./stroke.js";

describe("strokePoints", () => {
  it("returns the points after the start, up to the end, not farther apart than the spacing", () => {
    assert.deepEqual(strokePoints({ x: 0, y: 0 }, { x: 30, y: 0 }, 10), [
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ]);
  });

  it("adds a step when the length is not a multiple of the spacing, so that no step is longer than the spacing", () => {
    assert.deepEqual(strokePoints({ x: 0, y: 0 }, { x: 24, y: 0 }, 10), [
      { x: 8, y: 0 },
      { x: 16, y: 0 },
      { x: 24, y: 0 },
    ]);
  });

  it("splits a diagonal move into equal steps", () => {
    assert.deepEqual(strokePoints({ x: 10, y: 20 }, { x: 16, y: 12 }, 5), [
      { x: 13, y: 16 },
      { x: 16, y: 12 },
    ]);
  });

  it("returns only the end for a move that is shorter than the spacing, or no move", () => {
    assert.deepEqual(strokePoints({ x: 0, y: 0 }, { x: 3, y: 4 }, 10), [{ x: 3, y: 4 }]);
    assert.deepEqual(strokePoints({ x: 7, y: 7 }, { x: 7, y: 7 }, 10), [{ x: 7, y: 7 }]);
  });
});
