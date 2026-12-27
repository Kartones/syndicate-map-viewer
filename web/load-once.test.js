import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createLoadOnce } from "./load-once.js";

describe("createLoadOnce", () => {
  it("shares one load between concurrent callers", async () => {
    const pendingLoad = Promise.withResolvers();
    let loadCount = 0;
    const loadOnce = createLoadOnce(() => {
      loadCount++;

      return pendingLoad.promise;
    });

    const callers = [loadOnce(), loadOnce()];
    pendingLoad.resolve("sprites");

    assert.deepEqual(await Promise.all(callers), ["sprites", "sprites"]);
    assert.equal(loadCount, 1);
  });

  it("does not repeat a successful load", async () => {
    let loadCount = 0;
    const loadOnce = createLoadOnce(async () => ++loadCount);

    assert.equal(await loadOnce(), 1);
    assert.equal(await loadOnce(), 1);
  });

  it("tries again after a failed load", async () => {
    let loadCount = 0;
    const loadOnce = createLoadOnce(async () => {
      loadCount++;

      if (loadCount === 1) {
        throw new Error("network down");
      }

      return "sprites";
    });

    await assert.rejects(loadOnce(), /network down/);
    assert.equal(await loadOnce(), "sprites");
    assert.equal(loadCount, 2);
  });
});
