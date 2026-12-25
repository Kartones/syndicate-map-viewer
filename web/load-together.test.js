import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { loadTogether } from "./load-together.js";

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

describe("loadTogether", () => {
  it("holds each result until the last load ends", async () => {
    const slow = Promise.withResolvers();
    const seen = [];
    const [first, second] = loadTogether([Promise.resolve("palette"), slow.promise]);

    first.then((value) => seen.push(value));
    second.then((value) => seen.push(value));
    await nextTurn();
    assert.deepEqual(seen, []);

    slow.resolve("scene");
    await nextTurn();
    assert.deepEqual(seen, ["palette", "scene"]);
  });

  it("gives the result of one load when the other one fails", async () => {
    const [first, second] = loadTogether([Promise.resolve("palette"), Promise.reject(new Error("no level"))]);

    await assert.rejects(second, { message: "no level" });
    assert.equal(await first, "palette");
  });
});
