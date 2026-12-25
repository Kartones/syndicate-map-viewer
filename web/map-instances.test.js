import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "../entities/map.js";
import { buildMapInstances, buildTileInstances, computeInstanceBounds } from "./map-instances.js";

const EMPTY = 0;
const EMPTY_TILES = new Set([EMPTY]);

// xSize=2, ySize=2, zSize=2; columns indexed as x + z * xSize
const buildMap = () =>
  new Map(2, 2, 2, [
    [5, EMPTY],
    [6, 7],
    [EMPTY, EMPTY],
    [8, 9],
  ]);

describe("buildMapInstances", () => {
  it("skips fully transparent tiles", () => {
    const instances = buildMapInstances(buildMap(), EMPTY_TILES);
    const atlasPositions = Array.from({ length: instances.count }, (_, index) => [
      instances.rects[index * 4],
      instances.rects[index * 4 + 1],
    ]);

    assert.equal(instances.count, 5);
    assert.deepEqual(atlasPositions, [[5 * 64, 0], [6 * 64, 0], [7 * 64, 0], [8 * 64, 0], [9 * 64, 0]]);
  });

  it("uses the 64x48 atlas cell of each tile number", () => {
    const map = new Map(1, 1, 1, [[35]]);

    const instances = buildMapInstances(map, EMPTY_TILES);

    assert.deepEqual([...instances.rects], [3 * 64, 2 * 48, 64, 48]);
  });

  it("projects tiles like the map exporter, with y pointing up", () => {
    const instances = buildMapInstances(buildMap(), EMPTY_TILES);
    const screenPositions = Array.from({ length: instances.count }, (_, index) => [
      instances.offsets[index * 3],
      instances.offsets[index * 3 + 1],
    ]);

    // exporter: ((x - z) * 32 + zSize * 32, (x + z) * 16 - y * 16), y negated here
    assert.deepEqual(screenPositions, [
      [64, 0],
      [96, -16],
      [96, 0],
      [64, -32],
      [64, -16],
    ]);
  });

  it("uses the depth key (x + z) * 1.5 + y", () => {
    const instances = buildMapInstances(buildMap(), EMPTY_TILES);
    const depths = Array.from({ length: instances.count }, (_, index) => instances.offsets[index * 3 + 2]);

    assert.deepEqual(depths, [0, 1.5, 2.5, 3, 4]);
    assert.equal(instances.maxDepth, 4);
  });

  it("orders every pair of overlapping tiles like the exporter paint order (z, then x, then y)", () => {
    const size = 5;
    const columns = Array.from({ length: size * size }, () => Array.from({ length: size }, () => 1));
    const instances = buildMapInstances(new Map(size, size, size, columns), EMPTY_TILES);
    const tiles = Array.from({ length: instances.count }, (_, index) => ({
      paintOrder: index,
      left: instances.offsets[index * 3],
      top: instances.offsets[index * 3 + 1],
      depth: instances.offsets[index * 3 + 2],
    }));
    const overlaps = (a, b) => Math.abs(a.left - b.left) < 64 && Math.abs(a.top - b.top) < 48;
    const wrongPairs = tiles.flatMap((later) =>
      tiles.filter((earlier) => earlier.paintOrder < later.paintOrder && overlaps(earlier, later) && earlier.depth >= later.depth)
    );

    assert.equal(wrongPairs.length, 0);
  });

  it("projects a map whose three sizes differ", () => {
    // xSize=3, ySize=2, zSize=4; columns indexed as x + z * xSize
    const columns = Array.from({ length: 12 }, () => [EMPTY, EMPTY]);
    columns[1] = [5, EMPTY];
    columns[9] = [6, EMPTY];
    columns[11] = [EMPTY, 7];

    const instances = buildMapInstances(new Map(3, 2, 4, columns), EMPTY_TILES);

    assert.deepEqual([...instances.offsets], [
      160, -16, 1.5,
      32, -48, 4.5,
      96, -64, 8.5,
    ]);
    assert.equal(instances.maxDepth, 8.5);
  });

  it("returns empty buffers when every tile is transparent", () => {
    const map = new Map(1, 2, 1, [[EMPTY, EMPTY]]);

    const instances = buildMapInstances(map, EMPTY_TILES);

    assert.equal(instances.count, 0);
    assert.equal(instances.offsets.length, 0);
    assert.equal(instances.rects.length, 0);
  });
});

describe("computeInstanceBounds", () => {
  it("covers the full 64x48 quad of every instance", () => {
    const instances = buildMapInstances(buildMap(), EMPTY_TILES);

    assert.deepEqual(computeInstanceBounds(instances), {
      minX: 64,
      maxX: 96 + 64,
      minY: -32 - 48,
      maxY: 0,
    });
  });

  it("returns a zero sized bounds when there are no instances", () => {
    const instances = buildMapInstances(new Map(1, 1, 1, [[EMPTY]]), EMPTY_TILES);

    assert.deepEqual(computeInstanceBounds(instances), { minX: 0, maxX: 0, minY: 0, maxY: 0 });
  });
});

describe("buildMapInstances with a level slice", () => {
  it("skips the tiles above the highest shown level and keeps the depth range of the whole map", () => {
    const instances = buildMapInstances(buildMap(), EMPTY_TILES, 0);

    assert.equal(instances.count, 3);
    assert.deepEqual([...instances.rects].filter((_, index) => index % 4 === 0), [5 * 64, 6 * 64, 8 * 64]);
    assert.equal(instances.maxDepth, 4);
  });

  it("shows each level when the highest shown level is the top of the map", () => {
    assert.equal(buildMapInstances(buildMap(), EMPTY_TILES, 1).count, 5);
  });
});

describe("buildTileInstances", () => {
  it("is one quad for each tile, at its position, with the atlas cell of its tile number, in the order of the list", () => {
    const tiles = [{ x: 1, y: 1, z: 0, tileNumber: 35 }, { x: 0, y: 0, z: 0, tileNumber: 1 }];
    const instances = buildTileInstances(buildMap(), tiles);

    assert.equal(instances.count, 2);
    assert.deepEqual([...instances.offsets], [96, 0, 2.5, 64, 0, 0]);
    assert.deepEqual([...instances.rects], [192, 96, 64, 48, 64, 0, 64, 48]);
  });

  it("is empty without a tile", () => {
    const instances = buildTileInstances(buildMap(), []);

    assert.equal(instances.count, 0);
    assert.equal(instances.offsets.length, 0);
  });
});
