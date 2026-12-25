import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parseGoTo } from "./go-to.js";

describe("parseGoTo", () => {
  it("reads a column and a row, with or without spaces", () => {
    assert.deepEqual(parseGoTo("64,48"), { column: { x: 64, z: 48, level: null } });
    assert.deepEqual(parseGoTo("  7 , 0 "), { column: { x: 7, z: 0, level: null } });
  });

  it("reads the numbers with a space between them, like the place fields of the panels", () => {
    assert.deepEqual(parseGoTo("64 48"), { column: { x: 64, z: 48, level: null } });
  });

  it("reads a level after the column and the row", () => {
    assert.deepEqual(parseGoTo("64, 48, 3"), { column: { x: 64, z: 48, level: 3 } });
  });

  it("reads the kind and the slot of an entity, in small or capital letters", () => {
    assert.deepEqual(parseGoTo("pedestrian 8"), { ref: { kind: "pedestrian", index: 8 } });
    assert.deepEqual(parseGoTo(" Vehicle  0 "), { ref: { kind: "vehicle", index: 0 } });
    assert.deepEqual(parseGoTo("object 399"), { ref: { kind: "object", index: 399 } });
    assert.deepEqual(parseGoTo("weapon 12"), { ref: { kind: "weapon", index: 12 } });
  });

  it("gives null for each other text", () => {
    ["", "64", "64,", "a,b", "64,48,3,1", "-1,5", "1.5,2", "door 3", "pedestrian", "pedestrian -1", "pedestrian 8 9"].forEach((text) =>
      assert.equal(parseGoTo(text), null, text)
    );
  });
});
