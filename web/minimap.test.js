import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { averageTileColors, buildMinimapImage, listEntityDots, listMinimapMarks, toMapPosition, viewportOutline } from "./minimap.js";

const ATLAS_WIDTH = 1024;
const ATLAS_HEIGHT = 768;

// An atlas where the tile 1 has two opaque texels, 10, 20, 30 and 30, 40, 50, and the tile 17 has one, 200, 100, 0
const buildAtlas = () => {
  const data = new Uint8Array(ATLAS_WIDTH * ATLAS_HEIGHT * 4);
  const write = (x, y, rgba) => data.set(rgba, (y * ATLAS_WIDTH + x) * 4);

  write(64, 0, [10, 20, 30, 255]);
  write(127, 47, [30, 40, 50, 255]);
  write(100, 10, [250, 250, 250, 0]);
  write(64, 48, [200, 100, 0, 255]);

  return { data, width: ATLAS_WIDTH, height: ATLAS_HEIGHT };
};

describe("averageTileColors", () => {
  const colors = averageTileColors(buildAtlas());

  it("gives the mean colour of the opaque texels of each tile", () => {
    assert.deepEqual(colors[1], [20, 30, 40]);
    assert.deepEqual(colors[17], [200, 100, 0]);
  });

  it("gives null for a tile with no opaque texel, and one entry for each of the 256 tiles", () => {
    assert.equal(colors[0], null);
    assert.equal(colors[2], null);
    assert.equal(colors.length, 256);
  });
});

describe("buildMinimapImage", () => {
  const COLORS = [null, [20, 30, 40], [200, 100, 0]];
  // x = 2, y = 2, z = 2
  const MAP = new TileMap(2, 2, 2, [[1, 2], [1, 0], [0, 0], [0, 2]]);

  it("has one pixel for each column, row after row, in the colour of its highest tile that has a colour", () => {
    const image = buildMinimapImage(MAP, COLORS, 1);

    assert.deepEqual([image.width, image.height], [2, 2]);
    assert.deepEqual([...image.data], [200, 100, 0, 255, 20, 30, 40, 255, 0, 0, 0, 255, 200, 100, 0, 255]);
  });

  it("ignores the tiles above the level slice", () => {
    assert.deepEqual([...buildMinimapImage(MAP, COLORS, 0).data], [20, 30, 40, 255, 20, 30, 40, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  });
});

describe("listEntityDots", () => {
  it("gives the column, the row and the kind of each entity", () => {
    const entities = [{ kind: "pedestrian", tileI: 640, tileJ: 256, tileK: 128 }, { kind: "vehicle", tileI: 255, tileJ: 2816, tileK: 0 }];

    assert.deepEqual(listEntityDots(entities), [{ x: 2, z: 1, kind: "pedestrian" }, { x: 0, z: 11, kind: "vehicle" }]);
  });
});

describe("listMinimapMarks", () => {
  it("gives the column and the row of each mark and keeps its colour", () => {
    const marks = [
      { ref: { kind: "pedestrian", index: 8 }, player: 1, color: [1, 0.5, 0], position: { tileI: 767, tileJ: 5120, tileK: 256 } },
      { ref: { kind: "pedestrian", index: 16 }, player: 2, color: [0, 1, 0], position: { tileI: 768, tileJ: 255, tileK: 0 } },
    ];

    assert.deepEqual(listMinimapMarks(marks), [{ x: 2, z: 20, color: [1, 0.5, 0] }, { x: 3, z: 0, color: [0, 1, 0] }]);
  });
});

describe("viewportOutline", () => {
  // The projection needs only the row count: the world point 96, 0 is the top corner of the column 0, 0 at level 0
  const MAP = { zSize: 2 };

  it("gives the 4 corners of the window on the ground plane, in columns: a diamond, not a rectangle", () => {
    const outline = viewportOutline({ x: 96, y: -32, zoom: 1 }, { width: 128, height: 64 }, MAP);

    assert.deepEqual(outline, [{ x: -1, z: 1 }, { x: 1, z: -1 }, { x: 3, z: 1 }, { x: 1, z: 3 }]);
  });

  it("covers half the columns at twice the zoom", () => {
    const outline = viewportOutline({ x: 96, y: -32, zoom: 2 }, { width: 128, height: 64 }, MAP);

    assert.deepEqual(outline, [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 2, z: 1 }, { x: 1, z: 2 }]);
  });
});

describe("toMapPosition", () => {
  const MAP = { xSize: 128, zSize: 96 };

  it("gives the position of a point of the minimap in entity units, on the ground", () => {
    assert.deepEqual(toMapPosition({ x: 10.5, z: 3.25 }, MAP), { tileI: 2688, tileJ: 832, tileK: 0 });
  });

  it("keeps the position inside the map", () => {
    assert.deepEqual(toMapPosition({ x: -4, z: 200 }, MAP), { tileI: 0, tileJ: 24575, tileK: 0 });
  });
});
