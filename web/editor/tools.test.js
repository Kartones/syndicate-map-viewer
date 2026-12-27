import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import {
  TOOL_ENTITIES,
  TOOL_ERASE,
  TOOL_EYEDROPPER,
  TOOL_INSPECT,
  TOOL_PAINT,
  TOOL_STACK,
  applyTool,
  highlightFor,
  isDragTool,
  isEditTool,
} from "./tools.js";
import { findEraseTile, findOpenAirTile } from "./tools/tile-tools.js";

// One column with 3 levels
const buildMap = () => new TileMap(1, 3, 1, [[10, 11, 12]]);
const SELECTED_TILE = 50;
const ERASE_TILE = 4;
const pickedAt = (y, tileNumber) => ({ x: 0, y, z: 0, tileNumber });

describe("applyTool", () => {
  it("paint replaces the picked tile with the selected tile", () => {
    const edited = applyTool(TOOL_PAINT, buildMap(), pickedAt(1, 11), SELECTED_TILE, ERASE_TILE);

    assert.deepEqual(edited.tilesData, [[10, 50, 12]]);
  });

  it("stack puts the selected tile one level above the picked tile", () => {
    const edited = applyTool(TOOL_STACK, buildMap(), pickedAt(1, 11), SELECTED_TILE, ERASE_TILE);

    assert.deepEqual(edited.tilesData, [[10, 11, 50]]);
  });

  it("stack does nothing above the highest level", () => {
    const map = buildMap();

    assert.equal(applyTool(TOOL_STACK, map, pickedAt(2, 12), SELECTED_TILE, ERASE_TILE), map);
  });

  it("erase replaces the picked tile with the erase tile", () => {
    const edited = applyTool(TOOL_ERASE, buildMap(), pickedAt(0, 10), SELECTED_TILE, ERASE_TILE);

    assert.deepEqual(edited.tilesData, [[4, 11, 12]]);
  });

  it("erase writes the open air tile under open air and at the top of the map, and the erase tile under a solid tile", () => {
    const map = new TileMap(1, 3, 1, [[10, 11, 3]]);
    const erase = (source, level) => applyTool(TOOL_ERASE, source, { x: 0, y: level, z: 0, tileNumber: source.tilesData[0][level] }, SELECTED_TILE, 0, 3);

    assert.deepEqual(erase(map, 1).tilesData, [[10, 3, 3]]);
    assert.deepEqual(erase(buildMap(), 2).tilesData, [[10, 11, 3]]);
    assert.deepEqual(erase(buildMap(), 1).tilesData, [[10, 0, 12]]);
    assert.deepEqual(erase(map, 0).tilesData, [[0, 11, 3]]);
  });

  it("inspect and eyedropper do not change the map, and no tool changes it without a picked tile", () => {
    const map = buildMap();

    assert.equal(applyTool(TOOL_INSPECT, map, pickedAt(0, 10), SELECTED_TILE, ERASE_TILE), map);
    assert.equal(applyTool(TOOL_EYEDROPPER, map, pickedAt(0, 10), SELECTED_TILE, ERASE_TILE), map);
    assert.equal(applyTool(TOOL_PAINT, map, null, SELECTED_TILE, ERASE_TILE), map);
  });
});

describe("highlightFor", () => {
  it("shows the picked tile for the tools that act on it", () => {
    [TOOL_INSPECT, TOOL_ERASE, TOOL_EYEDROPPER].forEach((tool) => {
      assert.deepEqual(highlightFor(tool, buildMap(), pickedAt(1, 11), SELECTED_TILE), pickedAt(1, 11), tool);
    });
  });

  it("shows the selected tile in place of the picked tile for paint", () => {
    assert.deepEqual(highlightFor(TOOL_PAINT, buildMap(), pickedAt(1, 11), SELECTED_TILE), { x: 0, y: 1, z: 0, tileNumber: 50 });
  });

  it("shows the selected tile at the level above for stack, and nothing above the highest level", () => {
    assert.deepEqual(highlightFor(TOOL_STACK, buildMap(), pickedAt(1, 11), SELECTED_TILE), { x: 0, y: 2, z: 0, tileNumber: 50 });
    assert.equal(highlightFor(TOOL_STACK, buildMap(), pickedAt(2, 12), SELECTED_TILE), null);
  });

  it("shows no tile for the entities tool, which does not act on tiles", () => {
    assert.equal(highlightFor(TOOL_ENTITIES, buildMap(), pickedAt(1, 11), SELECTED_TILE), null);
  });

  it("shows nothing without a picked tile", () => {
    assert.equal(highlightFor(TOOL_PAINT, buildMap(), null, SELECTED_TILE), null);
  });
});

describe("the entities tool", () => {
  it("does not change the map, uses the click and does not paint along a drag", () => {
    const map = buildMap();

    assert.equal(applyTool(TOOL_ENTITIES, map, pickedAt(0, 10), SELECTED_TILE, ERASE_TILE), map);
    assert.deepEqual([isEditTool(TOOL_ENTITIES), isDragTool(TOOL_ENTITIES)], [true, false]);
  });
});

describe("tool kinds", () => {
  it("only paint and erase continue along a drag", () => {
    const tools = [TOOL_INSPECT, TOOL_PAINT, TOOL_STACK, TOOL_ERASE, TOOL_EYEDROPPER];

    assert.deepEqual(tools.map(isDragTool), [false, true, false, true, false]);
  });

  it("each tool but inspect uses the click, so the plain drag does not pan", () => {
    const tools = [TOOL_INSPECT, TOOL_PAINT, TOOL_STACK, TOOL_ERASE, TOOL_EYEDROPPER];

    assert.deepEqual(tools.map(isEditTool), [false, true, true, true, true]);
  });
});

describe("findEraseTile", () => {
  it("returns the lowest number of the fully transparent tiles", () => {
    assert.equal(findEraseTile(new Set([7, 3, 9])), 3);
  });

  it("returns null when no tile is fully transparent", () => {
    assert.equal(findEraseTile(new Set()), null);
  });
});

describe("findOpenAirTile", () => {
  it("is the tile 3 when the tile set draws nothing for it", () => {
    assert.equal(findOpenAirTile(new Set([0, 1, 2, 3, 4])), 3);
  });

  it("is the erase tile when the tile 3 has a picture, and null with no transparent tile", () => {
    assert.equal(findOpenAirTile(new Set([7, 9])), 7);
    assert.equal(findOpenAirTile(new Set()), null);
  });
});
