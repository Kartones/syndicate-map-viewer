import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildOverlayGeometry } from "./overlay-geometry.js";

// The projection needs only the row count of the map. The position 256, 256, 128 is at the world point 96, -32.
const MAP = { zSize: 2 };
const HERE = { tileI: 256, tileJ: 256, tileK: 128 };
// At the world point 160, -32: a line from HERE to it is horizontal
const BESIDE = { tileI: 512, tileJ: 0, tileK: 128 };
const YELLOW = [1, 0.9, 0.2];
const RED = [1, 0.2, 0.2];
const NOTHING = { lines: [], markers: [], rings: [] };

const rounded = (values) => [...values].map((value) => Math.round(value * 100) / 100);

describe("buildOverlayGeometry", () => {
  it("gives a line as two quads of two triangles: a dark one of 5 pixels and, over it, one of 3 pixels in its colour", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, lines: [{ from: HERE, to: BESIDE, color: YELLOW }] }, MAP);

    assert.deepEqual([...fills.positions], [
      96, -29.5, 0, 160, -29.5, 0, 160, -34.5, 0, 96, -29.5, 0, 160, -34.5, 0, 96, -34.5, 0,
      96, -30.5, 0, 160, -30.5, 0, 160, -33.5, 0, 96, -30.5, 0, 160, -33.5, 0, 96, -33.5, 0,
    ]);
    assert.deepEqual(rounded(fills.colors.subarray(0, 3)), [0.05, 0.05, 0.05]);
    assert.deepEqual(rounded(fills.colors.subarray(18, 21)), [1, 0.9, 0.2]);
    assert.equal(fills.count, 12);
  });

  it("gives a line with its own width as a quad of that width over a dark quad that is 2 pixels wider", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, lines: [{ from: HERE, to: BESIDE, color: YELLOW, width: 8 }] }, MAP);

    assert.deepEqual([...fills.positions], [
      96, -27, 0, 160, -27, 0, 160, -37, 0, 96, -27, 0, 160, -37, 0, 96, -37, 0,
      96, -28, 0, 160, -28, 0, 160, -36, 0, 96, -28, 0, 160, -36, 0, 96, -36, 0,
    ]);
  });

  it("gives no quad for a line between two positions at one point", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, lines: [{ from: HERE, to: HERE, color: YELLOW }] }, MAP);

    assert.equal(fills.count, 0);
  });

  it("gives a marker as a filled diamond of 16 x 8 pixels around its point: two triangles", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, markers: [{ position: HERE, color: RED }] }, MAP);

    assert.deepEqual([...fills.positions], [88, -32, 0, 96, -28, 0, 104, -32, 0, 88, -32, 0, 104, -32, 0, 96, -36, 0]);
    assert.equal(fills.count, 6);
    assert.equal(fills.colors.length, 18);
  });

  it("gives a ring as 5 lines: the outline of a diamond of 48 x 24 pixels and a line of 32 pixels up from its point", () => {
    const { fills } = buildOverlayGeometry({ ...NOTHING, rings: [{ position: HERE, color: RED }] }, MAP);

    assert.equal(fills.count, 60);
    assert.deepEqual([...fills.positions.subarray(-18)], [94.5, -32, 0, 94.5, 0, 0, 97.5, 0, 0, 94.5, -32, 0, 97.5, 0, 0, 97.5, -32, 0]);
    assert.deepEqual(rounded(fills.colors.subarray(-3)), [1, 0.2, 0.2]);
  });

  it("draws the markers over the lines, and the parts that are on top after each other part", () => {
    const overlay = {
      lines: [{ from: HERE, to: BESIDE, color: YELLOW, isOnTop: true }, { from: HERE, to: BESIDE, color: RED }],
      markers: [{ position: HERE, color: YELLOW, isOnTop: true }, { position: BESIDE, color: RED }],
      rings: [],
    };
    const { fills } = buildOverlayGeometry(overlay, MAP);
    const colorOfVertex = (vertex) => rounded(fills.colors.subarray(vertex * 3, vertex * 3 + 3)).join();

    assert.equal(fills.count, 36);
    assert.deepEqual([6, 12, 24, 30].map(colorOfVertex), ["1,0.2,0.2", "1,0.2,0.2", "1,0.9,0.2", "1,0.9,0.2"]);
    assert.deepEqual([...fills.positions.subarray(36, 39)], [152, -32, 0]);
  });

  it("gives empty arrays for an overlay with nothing", () => {
    const { fills } = buildOverlayGeometry(NOTHING, MAP);

    assert.deepEqual([fills.count, fills.positions.length], [0, 0]);
  });
});
