import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildOverlayGeometry } from "./overlay-geometry.js";

// The projection needs only the row count of the map. The position 256, 256, 128 is at the world point 96, -32.
const MAP = { zSize: 2 };
const HERE = { tileI: 256, tileJ: 256, tileK: 128 };
const THERE = { tileI: 512, tileJ: 256, tileK: 128 };
const YELLOW = [1, 0.9, 0.2];
const RED = [1, 0.2, 0.2];
const NOTHING = { lines: [], markers: [], rings: [] };

describe("buildOverlayGeometry", () => {
  it("gives the two world points of a line, with its colour for each point", () => {
    const { lines } = buildOverlayGeometry({ ...NOTHING, lines: [{ from: HERE, to: THERE, color: YELLOW }] }, MAP);

    assert.deepEqual([...lines.positions], [96, -32, 0, 128, -48, 0]);
    assert.deepEqual([...lines.colors].map((value) => Math.round(value * 10) / 10), [1, 0.9, 0.2, 1, 0.9, 0.2]);
    assert.equal(lines.count, 2);
  });

  it("gives a marker as a filled diamond of 16 x 8 pixels around its point: two triangles", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, markers: [{ position: HERE, color: RED }] }, MAP);

    assert.deepEqual([...fills.positions], [88, -32, 0, 96, -28, 0, 104, -32, 0, 88, -32, 0, 104, -32, 0, 96, -36, 0]);
    assert.equal(fills.count, 6);
    assert.equal(fills.colors.length, 18);
  });

  it("gives a ring as the outline of a diamond of 48 x 24 pixels and a line of 32 pixels up from its point", () => {
    const { lines, fills } = buildOverlayGeometry({ ...NOTHING, rings: [{ position: HERE, color: RED }] }, MAP);

    assert.deepEqual(
      [...lines.positions],
      [
        72, -32, 0, 96, -20, 0,
        96, -20, 0, 120, -32, 0,
        120, -32, 0, 96, -44, 0,
        96, -44, 0, 72, -32, 0,
        96, -32, 0, 96, 0, 0,
      ]
    );
    assert.equal(lines.count, 10);
    assert.equal(fills.count, 0);
  });

  it("gives empty arrays for an overlay with nothing", () => {
    const { lines, fills } = buildOverlayGeometry(NOTHING, MAP);

    assert.deepEqual([lines.count, lines.positions.length, fills.count, fills.positions.length], [0, 0, 0, 0]);
  });
});
