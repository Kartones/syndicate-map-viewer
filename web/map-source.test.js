import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { editedMapSource, listMapOptions, parseMapSource } from "./map-source.js";

describe("listMapOptions", () => {
  it("offers each original map and, after it, its edited copy when one exists", () => {
    const files = { maps: ["MAP01.DAT", "MAP02.DAT", "MAP03.DAT"], editedMaps: ["MAP02.DAT"] };

    assert.deepEqual(listMapOptions(files), [
      { label: "MAP01.DAT", value: "MAP01.DAT" },
      { label: "MAP02.DAT", value: "MAP02.DAT" },
      { label: "MAP02.DAT (edited)", value: "edited/MAP02.DAT" },
      { label: "MAP03.DAT", value: "MAP03.DAT" },
    ]);
  });

  it("does not offer an edited copy of a map that has no original", () => {
    const files = { maps: ["MAP01.DAT"], editedMaps: ["MAP77.DAT"] };

    assert.deepEqual(listMapOptions(files), [{ label: "MAP01.DAT", value: "MAP01.DAT" }]);
  });
});

describe("parseMapSource", () => {
  it("splits a selector value into the file name and the edited flag", () => {
    assert.deepEqual(parseMapSource("MAP01.DAT"), { name: "MAP01.DAT", isEdited: false });
    assert.deepEqual(parseMapSource("edited/MAP01.DAT"), { name: "MAP01.DAT", isEdited: true });
  });
});

describe("editedMapSource", () => {
  it("gives the selector value of the edited copy of a map", () => {
    assert.equal(editedMapSource("MAP07.DAT"), "edited/MAP07.DAT");
  });
});
