import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { describeLimitLines, toMinimapRect, toTileRect } from "./view-limits.js";

const LIMITS = { minX: 78, minY: 42, maxX: 151, maxY: 99 };
const COLOR = [0.45, 1, 0.45];

describe("toTileRect", () => {
  it("divides each limit by 2 to get tiles, like FreeSynd: x is a column and y is a row", () => {
    assert.deepEqual(toTileRect(LIMITS), { minX: 39, minZ: 21, maxX: 75.5, maxZ: 49.5 });
  });
});

describe("describeLimitLines", () => {
  it("gives the 4 sides of the rectangle on the ground, in entity units of 256 for a tile, as lines of 8 pixels", () => {
    const corners = [
      { tileI: 9984, tileJ: 5376, tileK: 0 },
      { tileI: 19328, tileJ: 5376, tileK: 0 },
      { tileI: 19328, tileJ: 12672, tileK: 0 },
      { tileI: 9984, tileJ: 12672, tileK: 0 },
    ];

    assert.deepEqual(describeLimitLines(toTileRect(LIMITS)), [
      { from: corners[0], to: corners[1], color: COLOR, isOnTop: false, width: 8 },
      { from: corners[1], to: corners[2], color: COLOR, isOnTop: false, width: 8 },
      { from: corners[2], to: corners[3], color: COLOR, isOnTop: false, width: 8 },
      { from: corners[3], to: corners[0], color: COLOR, isOnTop: false, width: 8 },
    ]);
  });

  it("gives no line without a rectangle", () => {
    assert.deepEqual(describeLimitLines(null), []);
  });
});

describe("toMinimapRect", () => {
  it("gives the left, the top, the width and the height in pixels of the minimap", () => {
    assert.deepEqual(toMinimapRect(toTileRect(LIMITS), 2), { left: 78, top: 42, width: 73, height: 57 });
  });
});
