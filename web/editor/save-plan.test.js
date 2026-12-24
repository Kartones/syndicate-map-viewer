import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { planSave } from "./save-plan.js";

const MAP = { name: "map" };
const LEVEL = new Uint8Array(1);
const saved = { map: MAP, level: LEVEL };

describe("planSave", () => {
  it("writes only the file that has changes", () => {
    assert.deepEqual(planSave({ present: { map: {}, level: LEVEL }, saved }), { map: true, level: false });
    assert.deepEqual(planSave({ present: { map: MAP, level: new Uint8Array(1) }, saved }), { map: false, level: true });
  });

  it("writes both files when both have changes", () => {
    assert.deepEqual(planSave({ present: { map: {}, level: new Uint8Array(1) }, saved }), { map: true, level: true });
  });

  it("writes a copy of the map and of the level when nothing has changes", () => {
    assert.deepEqual(planSave({ present: saved, saved }), { map: true, level: true });
  });

  it("writes no level when no level is loaded", () => {
    const tilesOnly = { map: MAP, level: null };

    assert.deepEqual(planSave({ present: tilesOnly, saved: tilesOnly }), { map: true, level: false });
    assert.deepEqual(planSave({ present: { map: {}, level: null }, saved: tilesOnly }), { map: true, level: false });
  });
});
