import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { buildTileOpacity, pickAt, pickEntity, pickTile } from "./picking.js";

const TILE_PIXELS = 64 * 48;
const EMPTY = 0;
const SOLID = 1;
const HOLED = 2;
// Tile 2 is opaque but for the pixel of column 6, row 8
const HOLE_INDEX = 8 * 64 + 6;

const TILE_OPACITY = [
  new Uint8Array(TILE_PIXELS),
  new Uint8Array(TILE_PIXELS).fill(1),
  new Uint8Array(TILE_PIXELS).fill(1).fill(0, HOLE_INDEX, HOLE_INDEX + 1),
];

/*
  2 x 2 columns (zSize 2, so the base x is 64). Image rectangles, x right and y down:
  column (0, 0) level 0: x 64..127, y 0..47      level 1: y -16..31
  column (1, 1) level 0: x 64..127, y 32..79     level 1: y 16..63
*/
const buildMap = ({ back = [EMPTY, EMPTY], front = [EMPTY, EMPTY] }) =>
  new TileMap(2, 2, 2, [back, [EMPTY, EMPTY], [EMPTY, EMPTY], front]);

// World y points up, so the pixel row 40 is at y = -40.5
const at = (pixelX, pixelY) => ({ x: pixelX + 0.5, y: -pixelY - 0.5 });

describe("buildTileOpacity", () => {
  it("marks the pixels that are not transparent, row after row", () => {
    const pixels = Array.from({ length: TILE_PIXELS }, (_, index) => ({ transparent: index !== 65 }));

    const [mask] = buildTileOpacity([pixels]);

    assert.equal(mask.length, 3072);
    assert.deepEqual([mask[64], mask[65], mask[66]], [0, 1, 0]);
  });
});

describe("pickTile", () => {
  it("returns the tile whose image has an opaque pixel under the point", () => {
    const map = buildMap({ front: [SOLID, EMPTY] });

    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 40), 1), { x: 1, y: 0, z: 1, tileNumber: 1 });
  });

  it("returns null over an empty tile and outside the map", () => {
    const map = buildMap({ front: [SOLID, EMPTY] });

    assert.equal(pickTile(map, TILE_OPACITY, at(70, 10), 1), null);
    assert.equal(pickTile(map, TILE_OPACITY, at(5000, 5000), 1), null);
    assert.equal(pickTile(map, TILE_OPACITY, at(-5000, -5000), 1), null);
  });

  it("finds a tile from each part of its image and not from the pixels next to it", () => {
    // 3 x 3 columns: the image of column (1, 1) level 0 is x 96..159, y 32..79
    const columns = Array.from({ length: 9 }, (_, index) => [index === 4 ? SOLID : EMPTY]);
    const map = new TileMap(3, 1, 3, columns);
    const inside = [[96, 32], [159, 32], [100, 55], [150, 55], [96, 79], [159, 79]];
    const outside = [[95, 55], [160, 55], [120, 31], [120, 80]];

    inside.forEach(([x, y]) => {
      assert.deepEqual(pickTile(map, TILE_OPACITY, at(x, y), 0), { x: 1, y: 0, z: 1, tileNumber: 1 }, `${x}, ${y}`);
    });
    outside.forEach(([x, y]) => {
      assert.equal(pickTile(map, TILE_OPACITY, at(x, y), 0), null, `${x}, ${y}`);
    });
  });

  it("returns the higher tile of a column, which hides the lower tile", () => {
    const map = buildMap({ back: [SOLID, SOLID] });

    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 10), 1), { x: 0, y: 1, z: 0, tileNumber: 1 });
    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 40), 1), { x: 0, y: 0, z: 0, tileNumber: 1 });
  });

  it("returns the tile of the row in front, which hides the row behind", () => {
    const map = buildMap({ back: [SOLID, SOLID], front: [SOLID, EMPTY] });

    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 40), 1), { x: 1, y: 0, z: 1, tileNumber: 1 });
    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 20), 1), { x: 0, y: 1, z: 0, tileNumber: 1 });
  });

  it("returns the tile behind through a transparent pixel of the tile in front", () => {
    const map = buildMap({ back: [SOLID, EMPTY], front: [HOLED, EMPTY] });

    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 40), 1), { x: 0, y: 0, z: 0, tileNumber: 1 });
    assert.deepEqual(pickTile(map, TILE_OPACITY, at(71, 40), 1), { x: 1, y: 0, z: 1, tileNumber: 2 });
    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 41), 1), { x: 1, y: 0, z: 1, tileNumber: 2 });
  });

  it("does not return a tile above the highest shown level", () => {
    const map = buildMap({ back: [SOLID, SOLID] });

    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, 10), 0), { x: 0, y: 0, z: 0, tileNumber: 1 });
    assert.equal(pickTile(map, TILE_OPACITY, at(70, -5), 0), null);
    assert.deepEqual(pickTile(map, TILE_OPACITY, at(70, -5), 1), { x: 0, y: 1, z: 0, tileNumber: 1 });
  });
});

const OPAQUE = { transparent: false };
const CLEAR = { transparent: true };

/*
  A frame of 4 x 3 pixels. For an entity at tileI 256, tileJ 256, tileK 128 on a map with zSize 2 the anchor is at
  x 96, y 32 (y down), so the frame is at x 94..97, y 29..31. The pixel of column 1, row 1 (x 95, y 30) is transparent.
*/
const FRAME = {
  width: 4,
  height: 3,
  originX: -2,
  originY: -3,
  pixels: [OPAQUE, OPAQUE, OPAQUE, OPAQUE, OPAQUE, CLEAR, OPAQUE, OPAQUE, OPAQUE, OPAQUE, OPAQUE, OPAQUE],
};
const FRAMES = new Map([[7, FRAME]]);
const buildEntity = (fields) => ({ kind: "pedestrian", index: 0, tileI: 256, tileJ: 256, tileK: 128, currentFrame: 7, ...fields });
const EMPTY_MAP = buildMap({});

describe("pickEntity", () => {
  it("returns the entity whose frame has an opaque pixel under the point, with its depth key", () => {
    const entity = buildEntity({});

    assert.deepEqual(pickEntity([entity], FRAMES, EMPTY_MAP, at(94, 29)), { entity, depth: 4.75 });
    assert.deepEqual(pickEntity([entity], FRAMES, EMPTY_MAP, at(97, 31)), { entity, depth: 4.75 });
  });

  it("returns null on a transparent pixel of the frame and outside the frame", () => {
    const entities = [buildEntity({})];

    assert.equal(pickEntity(entities, FRAMES, EMPTY_MAP, at(95, 30)), null);
    assert.equal(pickEntity(entities, FRAMES, EMPTY_MAP, at(93, 29)), null);
    assert.equal(pickEntity(entities, FRAMES, EMPTY_MAP, at(98, 29)), null);
    assert.equal(pickEntity(entities, FRAMES, EMPTY_MAP, at(94, 28)), null);
    assert.equal(pickEntity(entities, FRAMES, EMPTY_MAP, at(94, 32)), null);
  });

  it("ignores an entity whose frame has no image", () => {
    assert.equal(pickEntity([buildEntity({ currentFrame: 8 })], FRAMES, EMPTY_MAP, at(94, 29)), null);
  });

  it("returns the later entity when two entities with the same depth key cover the point", () => {
    const first = buildEntity({ index: 2 });
    const second = buildEntity({ index: 3 });

    assert.equal(pickEntity([first, second], FRAMES, EMPTY_MAP, at(94, 29)).entity, second);
    assert.equal(pickEntity([second, first], FRAMES, EMPTY_MAP, at(94, 29)).entity, first);
  });

  it("returns the nearer of two entities that cover the point", () => {
    // Same screen position as the entity of the other tests, but one tile nearer and two levels higher
    const raised = buildEntity({ index: 5, tileI: 512, tileJ: 512, tileK: 384 });
    const plain = buildEntity({ index: 6 });

    assert.equal(pickEntity([raised, plain], FRAMES, EMPTY_MAP, at(94, 29)).entity, raised);
    assert.equal(pickEntity([plain, raised], FRAMES, EMPTY_MAP, at(94, 29)).entity, raised);
  });
});

describe("pickAt", () => {
  // Column (1, 1) of a map with 3 levels: level 1 is at x 64..127, y 16..63 and level 2 at y 0..47
  const buildScene = (frontColumn) => ({
    map: new TileMap(2, 3, 2, [[0, 0, 0], [0, 0, 0], [0, 0, 0], frontColumn]),
    tileOpacity: TILE_OPACITY,
    entities: [buildEntity({})],
    composedFrames: FRAMES,
    maxLevel: 2,
  });

  it("returns the entity when it is in front of the tile under the point", () => {
    const hit = pickAt(buildScene([EMPTY, SOLID, EMPTY]), at(94, 29));

    assert.equal(hit.kind, "entity");
    assert.equal(hit.entity.currentFrame, 7);
  });

  it("returns the tile when it is in front of the entity", () => {
    const hit = pickAt(buildScene([EMPTY, SOLID, SOLID]), at(94, 29));

    assert.deepEqual(hit, { kind: "tile", tile: { x: 1, y: 2, z: 1, tileNumber: 1 } });
  });

  it("returns the tile where no entity is, the entity where no tile is, and null where nothing is", () => {
    const scene = buildScene([EMPTY, EMPTY, SOLID]);

    assert.deepEqual(pickAt(scene, at(120, 5)), { kind: "tile", tile: { x: 1, y: 2, z: 1, tileNumber: 1 } });
    assert.equal(pickAt(buildScene([EMPTY, EMPTY, EMPTY]), at(94, 29)).kind, "entity");
    assert.equal(pickAt(scene, at(10, 200)), null);
  });
});
