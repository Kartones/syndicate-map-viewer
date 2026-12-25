import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { formatHoverInfo, formatTileLabel } from "./hover-info.js";

const TILE_TYPES = Array.from({ length: 256 }, (_, tileNumber) => (tileNumber === 87 ? 10 : 16));

describe("formatHoverInfo", () => {
  it("shows the column, the level, the number and the type name of a tile", () => {
    const hit = { kind: "tile", tile: { x: 5, y: 2, z: 7, tileNumber: 87 } };

    assert.equal(formatHoverInfo(hit, TILE_TYPES), "Tile x 5, z 7, level 2 | tile 87 | Wall");
  });

  it("shows the number of a type that has no name", () => {
    const hit = { kind: "tile", tile: { x: 0, y: 0, z: 0, tileNumber: 3 } };

    assert.equal(formatHoverInfo(hit, TILE_TYPES), "Tile x 0, z 0, level 0 | tile 3 | Unknown (16)");
  });

  it("shows a tile without its type when the types are not loaded", () => {
    const hit = { kind: "tile", tile: { x: 5, y: 2, z: 7, tileNumber: 87 } };

    assert.equal(formatHoverInfo(hit, null), "Tile x 5, z 7, level 2 | tile 87");
  });

  it("shows the kind, the slot, the position, the frame and the subtype of an entity", () => {
    const entity = { kind: "vehicle", index: 12, tileI: 300, tileJ: 400, tileK: 128, currentFrame: 55, subtype: 21 };

    assert.equal(
      formatHoverInfo({ kind: "entity", entity }, TILE_TYPES),
      "Vehicle slot 12 | tileI 300, tileJ 400, tileK 128 | frame 55 | subtype 21"
    );
  });

  it("names the subtype of a vehicle and of an object, with the source of the name", () => {
    const vehicle = { kind: "vehicle", index: 0, tileI: 300, tileJ: 400, tileK: 128, currentFrame: 55, subtype: 13 };
    const object = { kind: "object", index: 4, tileI: 1, tileJ: 2, tileK: 3, currentFrame: 5, subtype: 12 };

    assert.equal(
      formatHoverInfo({ kind: "entity", entity: vehicle }, TILE_TYPES),
      "Vehicle slot 0 | tileI 300, tileJ 400, tileK 128 | frame 55 | subtype 13 (regular car, FreeSynd)"
    );
    assert.equal(
      formatHoverInfo({ kind: "entity", entity: object }, TILE_TYPES),
      "Object slot 4 | tileI 1, tileJ 2, tileK 3 | frame 5 | subtype 12 (door, closed)"
    );
  });

  it("adds what the editor can do with the entity when the caller gives it", () => {
    const entity = { kind: "object", index: 4, tileI: 1, tileJ: 2, tileK: 3, currentFrame: 5, subtype: 22 };

    assert.equal(
      formatHoverInfo({ kind: "entity", entity }, TILE_TYPES, "delete locked: scenario 3 points to it"),
      "Object slot 4 | tileI 1, tileJ 2, tileK 3 | frame 5 | subtype 22 (tree) | delete locked: scenario 3 points to it"
    );
  });

  it("shows the group of a pedestrian after its subtype, with its name", () => {
    const entity = { kind: "pedestrian", index: 4, tileI: 1, tileJ: 2, tileK: 3, currentFrame: 5, subtype: 6, group: 2 };

    assert.equal(
      formatHoverInfo({ kind: "entity", entity }, TILE_TYPES, "can move and be deleted"),
      "Pedestrian slot 4 | tileI 1, tileJ 2, tileK 3 | frame 5 | subtype 6 | group 2 (agent) | can move and be deleted"
    );
  });

  it("is empty when nothing is under the pointer", () => {
    assert.equal(formatHoverInfo(null, TILE_TYPES), "");
  });
});

describe("formatTileLabel", () => {
  it("shows the number and the type name of the selected tile", () => {
    assert.equal(formatTileLabel(87, TILE_TYPES), "Tile 87 | Wall");
    assert.equal(formatTileLabel(87, null), "Tile 87");
  });
});

describe("formatHoverInfo for a step of a script", () => {
  const marker = (step) => ({ kind: "step", marker: { owner: { kind: "pedestrian", index: 8 }, order: 1, step } });

  it("shows the pedestrian, the place in the script, the entry, the type and the position of a walk step", () => {
    const hit = marker({ index: 56, type: 1, link: 0, x: 101, z: 60, level: 2 });

    assert.equal(
      formatHoverInfo(hit, TILE_TYPES),
      "Script of pedestrian 8, step 2 | entry 56 | type 1, walk to a point | x 101, z 60, level 2 | drag to move it"
    );
  });

  it("says that a step of a different type cannot move", () => {
    const hit = marker({ index: 57, type: 8, link: 0, x: 103, z: 62, level: 2 });

    assert.equal(
      formatHoverInfo(hit, TILE_TYPES),
      "Script of pedestrian 8, step 2 | entry 57 | type 8, wait until an agent is in the zone of 5 x 7 tiles from this point | x 103, z 62, level 2 | cannot move"
    );
  });
});
