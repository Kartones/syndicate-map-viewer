import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createLatestOnly } from "./latest-only.js";

describe("createLatestOnly", () => {
  it("returns the value of a task that is still the latest one", async () => {
    const runLatest = createLatestOnly();

    assert.deepEqual(await runLatest(async () => "map"), { isLatest: true, value: "map" });
  });

  it("flags an older task that ends after a newer one started", async () => {
    const runLatest = createLatestOnly();
    const slowTask = Promise.withResolvers();

    const older = runLatest(() => slowTask.promise);
    const newer = runLatest(async () => "new");
    slowTask.resolve("old");

    assert.deepEqual(await older, { isLatest: false, value: undefined });
    assert.deepEqual(await newer, { isLatest: true, value: "new" });
  });

  it("hides the error of an outdated task", async () => {
    const runLatest = createLatestOnly();
    const slowTask = Promise.withResolvers();

    const older = runLatest(() => slowTask.promise);
    const newer = runLatest(async () => "new");
    slowTask.reject(new Error("old failure"));

    assert.deepEqual(await older, { isLatest: false, value: undefined });
    assert.equal((await newer).isLatest, true);
  });

  it("passes on the error of the latest task", async () => {
    const runLatest = createLatestOnly();

    await assert.rejects(runLatest(async () => { throw new Error("failure"); }), /failure/);
  });

  it("keeps separate guards independent", async () => {
    const runLatestScene = createLatestOnly();
    const runLatestPalette = createLatestOnly();
    const slowTask = Promise.withResolvers();

    const scene = runLatestScene(() => slowTask.promise);
    await runLatestPalette(async () => "palette");
    slowTask.resolve("scene");

    assert.deepEqual(await scene, { isLatest: true, value: "scene" });
  });
});
