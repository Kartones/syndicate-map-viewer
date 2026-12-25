import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { buildEntityInstances } from "./entity-instances.js";

// xSize=4, ySize=3, zSize=2
const MAP = new TileMap(4, 3, 2, Array.from({ length: 8 }, () => [1, 0, 0]));

const FRAMES = new Map([
  [10, { width: 21, height: 29, originX: -11, originY: -28 }],
  [20, { width: 81, height: 49, originX: -43, originY: -27 }],
]);
const RECTS = new Map([
  [10, { x: 81, y: 0, width: 21, height: 29 }],
  [20, { x: 0, y: 0, width: 81, height: 49 }],
]);

const buildEntity = (fields) => ({ kind: "pedestrian", tileI: 0, tileJ: 0, tileK: 0, currentFrame: 10, ...fields });

const instanceAt = (instances, index) => ({
  offset: [...instances.offsets.slice(index * 3, index * 3 + 3)],
  rect: [...instances.rects.slice(index * 4, index * 4 + 4)],
});

describe("buildEntityInstances", () => {
  it("places the frame canvas relative to the projected anchor, with y pointing up", () => {
    const entity = buildEntity({ tileI: 512, tileJ: 256, tileK: 256 });

    const instances = buildEntityInstances([entity], FRAMES, RECTS, MAP);

    // anchor at screen (128, 32) with y down, frame origin (-11, -28)
    assert.equal(instances.count, 1);
    assert.deepEqual(instanceAt(instances, 0).offset.slice(0, 2), [117, -4]);
  });

  it("rounds a half pixel anchor down, in x and in y", () => {
    const entity = buildEntity({ tileI: 518, tileJ: 258, tileK: 264 });

    const [x, y] = instanceAt(buildEntityInstances([entity], FRAMES, RECTS, MAP), 0).offset;

    // anchor at screen (128.5, 31.5) with y down
    assert.deepEqual([x, y], [117, -3]);
  });

  it("uses the atlas rect of the current frame", () => {
    const entities = [buildEntity({ currentFrame: 20 }), buildEntity({ currentFrame: 10 })];

    const instances = buildEntityInstances(entities, FRAMES, RECTS, MAP);

    assert.deepEqual(instanceAt(instances, 0).rect, [0, 0, 81, 49]);
    assert.deepEqual(instanceAt(instances, 1).rect, [81, 0, 21, 29]);
  });

  it("puts an entity in front of its floor and the next row floor, behind the tiles that can hide it", () => {
    const entity = buildEntity({ tileI: 2 * 256 + 100, tileJ: 1 * 256 + 200, tileK: 2 * 128 });

    const instances = buildEntityInstances([entity], FRAMES, RECTS, MAP);
    const depth = instanceAt(instances, 0).offset[2];
    const ownFloor = 3 * 1.5 + 1;
    const nextRowFloor = 4 * 1.5 + 1;
    const ownColumnAbove = 3 * 1.5 + 3;
    const nextRowSameLevel = 4 * 1.5 + 2;

    assert.equal(depth, 7.25);
    assert.ok(depth > ownFloor && depth > nextRowFloor);
    assert.ok(depth < ownColumnAbove && depth < nextRowSameLevel);
    assert.equal(instances.maxDepth, 7.25);
  });

  it("uses the level that holds tileK for the depth, not the nearest one", () => {
    const entity = buildEntity({ tileI: 2 * 256 + 255, tileJ: 1 * 256 + 255, tileK: 2 * 128 + 64 });

    const instances = buildEntityInstances([entity], FRAMES, RECTS, MAP);

    assert.equal(instanceAt(instances, 0).offset[2], 7.25);
  });

  it("skips entities whose frame has no image", () => {
    const entities = [buildEntity({ currentFrame: 999 }), buildEntity({ currentFrame: 10 })];

    const instances = buildEntityInstances(entities, FRAMES, RECTS, MAP);

    assert.equal(instances.count, 1);
    assert.deepEqual(instanceAt(instances, 0).rect, [81, 0, 21, 29]);
  });

  it("returns empty buffers for no entities", () => {
    const instances = buildEntityInstances([], FRAMES, RECTS, MAP);

    assert.deepEqual([instances.count, instances.offsets.length, instances.rects.length, instances.maxDepth], [0, 0, 0, 0]);
  });
});

describe("buildEntityInstances with a frame for each entity", () => {
  it("draws the frame that frameOf names, and no quad for an entity whose frame has no image", () => {
    const entities = [buildEntity({ currentFrame: 10 }), buildEntity({ currentFrame: 20 })];
    const frameOf = (entity) => (entity.currentFrame === 10 ? 20 : 999);
    const instances = buildEntityInstances(entities, FRAMES, RECTS, MAP, frameOf);

    assert.equal(instances.count, 1);
    assert.deepEqual([...instances.rects], [0, 0, 81, 49]);
  });
});
