import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { FLOOR_PLAIN, FLOOR_ROAD, canStep, findFloor, floorKindOfTile, standsOnFloor, tileFloorHeight } from "./floor.js";
import { Map } from "./map.js";

/*
  The type of each tile number of the tests. Tile 0 has the type 5 on purpose: the tile number 0 never has a floor.
  1: train floor (16). 2 and 5: ground (5). 3 and 4: none (0). 6, 7, 8, 9: the slopes 1, 2, 3, 4. 10: blocked (12).
  11 to 16: the road types 6, 7, 8, 9, 11, 15. 17: crossing (14). 18: roof (13). 19: wall (10).
*/
const TILE_TYPES = [5, 16, 5, 0, 0, 5, 1, 2, 3, 4, 12, 6, 7, 8, 9, 11, 15, 14, 13, 10];
const AIR = 3;
const NO_TRAIN = () => false;

// A map of 4 columns, 4 rows and 4 levels of open air, with the given stacks: { "column,row": [tiles from level 0] }
const buildWorld = (stacks, hasTrainAt = NO_TRAIN) => {
  const tilesData = Array.from({ length: 16 }, (_, index) => {
    const stack = stacks[`${index % 4},${Math.floor(index / 4)}`] ?? [];

    return [0, 1, 2, 3].map((level) => stack[level] ?? AIR);
  });

  return { map: new Map(4, 4, 4, tilesData), tileTypes: TILE_TYPES, hasTrainAt };
};

// The position at the sub-tile place (subI, subJ) of the tile (1, 2), at an altitude
const at = (subI, subJ, tileK) => ({ tileI: 256 + subI, tileJ: 512 + subJ, tileK });

const heightOf = (tileNumber, { tileI, tileJ, tileK }, options) => tileFloorHeight(buildWorld({ "1,2": [tileNumber] }), tileI, tileJ, tileK, options);

describe("tileFloorHeight", () => {
  it("gives the top of the tile for the ground, a wall, a roof and a crossing, at each place of the tile", () => {
    assert.deepEqual([5, 19, 18, 17].map((tile) => heightOf(tile, at(0, 0, 0))), [128, 128, 128, 128]);
    assert.deepEqual([at(255, 255, 127), at(128, 3, 64)].map((position) => heightOf(5, position)), [128, 128]);
  });

  it("gives the top of a tile of a higher level", () => {
    const world = buildWorld({ "1,2": [AIR, AIR, 5] });

    assert.equal(tileFloorHeight(world, 300, 600, 256), 384);
    assert.equal(tileFloorHeight(world, 300, 600, 383), 384);
    assert.equal(tileFloorHeight(world, 300, 600, 255), 0);
  });

  it("has no floor in a tile of type 0 and in the tile number 0, for each type", () => {
    assert.deepEqual([3, 4, 0].map((tile) => heightOf(tile, at(128, 128, 0))), [0, 0, 0]);
  });

  it("gives a slope of type 1 that falls along the rows, from 127 to 0", () => {
    assert.deepEqual([0, 1, 128, 254, 255].map((subJ) => heightOf(6, at(77, subJ, 0))), [127, 127, 63, 0, 0]);
  });

  it("gives a slope of type 2 that rises along the rows, from 0 to 127", () => {
    assert.deepEqual([0, 1, 2, 128, 255].map((subJ) => heightOf(7, at(77, subJ, 0))), [0, 0, 1, 64, 127]);
  });

  it("gives a slope of type 3 that rises along the columns, and a slope of type 4 that falls along them", () => {
    assert.deepEqual([0, 128, 255].map((subI) => heightOf(8, at(subI, 9, 0))), [0, 64, 127]);
    assert.deepEqual([0, 128, 255].map((subI) => heightOf(9, at(subI, 9, 0))), [127, 63, 0]);
  });

  it("adds the bottom of the level to the height of a slope", () => {
    const world = buildWorld({ "1,2": [AIR, 7] });

    assert.equal(tileFloorHeight(world, 256, 512 + 128, 130), 192);
  });

  it("gives a height far above the tile for the blocked type 12, so that nothing stands there", () => {
    assert.equal(heightOf(10, at(128, 128, 0)), 4096);
  });

  it("gives the floor of type 16 only when a train is on the tile", () => {
    const stacks = { "1,2": [1], "2,2": [1] };
    const world = buildWorld(stacks, (column, row) => column === 1 && row === 2);

    assert.equal(tileFloorHeight(world, 300, 600, 0), 128);
    assert.equal(tileFloorHeight(world, 600, 600, 0), 0);
    assert.equal(tileFloorHeight(buildWorld(stacks), 300, 600, 0), 0);
  });

  it("gives the top of a road tile, or a height that blocks a step when roads are blocked", () => {
    assert.deepEqual([11, 12, 13, 14, 15, 16].map((tile) => heightOf(tile, at(128, 128, 0))), Array(6).fill(128));
    assert.deepEqual([11, 12, 13, 14, 15, 16].map((tile) => heightOf(tile, at(128, 128, 0), { blocksRoads: true })), Array(6).fill(256));
  });

  it("does not block a crossing of type 14 and the ground when roads are blocked", () => {
    assert.deepEqual([17, 5].map((tile) => heightOf(tile, at(128, 128, 0), { blocksRoads: true })), [128, 128]);
  });

  it("has no floor outside the map and above the highest level", () => {
    const world = buildWorld({ "1,2": [5, 5, 5, 5] });

    assert.deepEqual([tileFloorHeight(world, 4 * 256, 600, 0), tileFloorHeight(world, 300, 4 * 256, 0), tileFloorHeight(world, 300, 600, 512), tileFloorHeight(world, 300, 600, -1)], [0, 0, 0, 0]);
  });
});

describe("findFloor", () => {
  it("finds the top of the tile below a position", () => {
    assert.equal(findFloor(buildWorld({ "1,2": [5] }), at(128, 128, 128)), 128);
  });

  it("finds the floor above a position that is inside a solid tile", () => {
    assert.equal(findFloor(buildWorld({ "1,2": [5, 5] }), at(128, 128, 128)), 256);
  });

  it("finds a floor that is one level lower", () => {
    assert.equal(findFloor(buildWorld({ "1,2": [5] }), at(128, 128, 256)), 128);
  });

  it("gives the bottom of the level two levels down when no tile is a floor", () => {
    assert.equal(findFloor(buildWorld({}), at(128, 128, 384)), 128);
    assert.equal(findFloor(buildWorld({}), at(128, 128, 128)), 0);
    assert.equal(findFloor(buildWorld({}), at(128, 128, 0)), -128);
  });

  it("finds the height of a slope at the place of the position", () => {
    const world = buildWorld({ "1,2": [7] });

    assert.deepEqual([findFloor(world, at(0, 200, 100)), findFloor(world, at(0, 20, 10)), findFloor(world, at(0, 255, 0))], [100, 10, 127]);
  });
});

describe("standsOnFloor", () => {
  it("is true on the top of a ground tile and false above it, below it and over the tile number 0", () => {
    const world = buildWorld({ "1,2": [5], "2,2": [0] });

    assert.deepEqual([128, 129, 127, 256].map((tileK) => standsOnFloor(world, at(128, 128, tileK))), [true, false, false, false]);
    assert.equal(standsOnFloor(world, { tileI: 600, tileJ: 600, tileK: 128 }), false);
  });

  it("is true at the height of a slope for the place in the tile, and false at a different height", () => {
    const world = buildWorld({ "1,2": [8] });

    assert.deepEqual([[100, 50], [100, 49], [255, 127]].map(([subI, tileK]) => standsOnFloor(world, at(subI, 0, tileK))), [true, false, true]);
  });

  it("is false at the low end of a slope of level 0: the game code reads the height 0 as no floor", () => {
    assert.equal(standsOnFloor(buildWorld({ "1,2": [8] }), at(0, 0, 0)), false);
    assert.equal(standsOnFloor(buildWorld({ "1,2": [5, 8] }), at(0, 0, 128)), true);
  });

  it("is false on a tile under a blocked tile of type 12", () => {
    assert.equal(standsOnFloor(buildWorld({ "1,2": [5, 10] }), at(128, 128, 128)), false);
  });
});

describe("floorKindOfTile", () => {
  const world = buildWorld({ "0,0": [5], "1,0": [5, 5], "2,0": [13], "3,0": [17], "0,1": [7], "1,1": [10], "2,1": [0], "3,1": [1], "0,2": [5, 10], "1,2": [7, 5] });
  const kindOf = (x, z, y = 0) => floorKindOfTile(world, { x, y, z });

  it("is a plain floor for the ground, a crossing and a slope with no floor above", () => {
    assert.deepEqual([kindOf(0, 0), kindOf(3, 0), kindOf(0, 1), kindOf(1, 0, 1)], [FLOOR_PLAIN, FLOOR_PLAIN, FLOOR_PLAIN, FLOOR_PLAIN]);
  });

  it("is a road for a road type", () => {
    assert.equal(kindOf(2, 0), FLOOR_ROAD);
  });

  it("is no floor for a tile under a floor, a blocked tile, the tile number 0, open air and a train floor with no train", () => {
    assert.deepEqual([kindOf(1, 0), kindOf(1, 1), kindOf(2, 1), kindOf(3, 3), kindOf(3, 1), kindOf(0, 2), kindOf(1, 2)], Array(7).fill(null));
  });

  it("is a floor for a train floor with a train, and for the highest level of the map", () => {
    const withTrain = buildWorld({ "3,1": [1], "2,2": [5, 5, 5, 5] }, (column, row) => column === 3 && row === 1);

    assert.equal(floorKindOfTile(withTrain, { x: 3, y: 0, z: 1 }), FLOOR_PLAIN);
    assert.equal(floorKindOfTile(withTrain, { x: 2, y: 3, z: 2 }), FLOOR_PLAIN);
  });
});

describe("canStep", () => {
  // Row 2: ground, ground one level higher on a base, a slope of type 3, a road (type 8), a crossing
  const world = buildWorld({ "0,2": [5], "1,2": [5, 5], "2,2": [5, 8], "3,2": [13], "0,3": [17], "1,3": [13] });
  const walker = { tileI: 128, tileJ: 512 + 128, tileK: 128, isAgent: false };

  it("accepts a step to a floor that is not more than 32 units above or below", () => {
    assert.equal(canStep(world, walker, { tileI: 100, tileJ: 512 + 200 }), true);
    assert.equal(canStep(world, { ...walker, tileK: 160 }, { tileI: 100, tileJ: 512 + 200 }), true);
    assert.equal(canStep(world, { ...walker, tileK: 161 }, { tileI: 100, tileJ: 512 + 200 }), false);
  });

  it("refuses a step to a floor that is one level higher", () => {
    assert.equal(canStep(world, walker, { tileI: 256 + 10, tileJ: 512 + 128 }), false);
  });

  it("accepts a step to a slope by its height at the target", () => {
    assert.equal(canStep(world, { ...walker, tileI: 256 + 250, tileK: 256 }, { tileI: 512 + 250, tileJ: 512 + 128 }), true);
    assert.equal(canStep(world, { ...walker, tileI: 256 + 250, tileK: 256 }, { tileI: 512 + 150, tileJ: 512 + 128 }), false);
    assert.equal(canStep(world, { ...walker, tileI: 512 + 10, tileK: 133 }, { tileI: 512 + 70, tileJ: 512 + 128 }), true);
    assert.equal(canStep(world, { ...walker, tileI: 512 + 10, tileK: 133 }, { tileI: 512 + 80, tileJ: 512 + 128 }), false);
  });

  it("refuses a step of a pedestrian that is not an agent from the ground to a road, and accepts it for an agent", () => {
    const fromGround = { tileI: 128, tileJ: 512 + 128, tileK: 128 };
    const road = { tileI: 768 + 128, tileJ: 512 + 128 };

    assert.equal(canStep(world, { ...fromGround, isAgent: false }, road), false);
    assert.equal(canStep(world, { ...fromGround, isAgent: true }, road), true);
  });

  it("accepts a step along a road for a pedestrian that stands on a road already", () => {
    const onRoad = { tileI: 768 + 128, tileJ: 512 + 128, tileK: 128, isAgent: false };

    assert.equal(canStep(world, onRoad, { tileI: 256 + 128, tileJ: 768 + 128 }), true);
  });

  it("accepts a step to a crossing for each pedestrian", () => {
    assert.equal(canStep(world, walker, { tileI: 128, tileJ: 768 + 128 }), true);
  });
});
