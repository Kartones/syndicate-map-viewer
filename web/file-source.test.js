import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { editedSource, listSourceOptions, parseSource } from "./file-source.js";

describe("listSourceOptions", () => {
  it("offers each original file and, after it, its edited copy when one exists", () => {
    assert.deepEqual(listSourceOptions(["MAP01.DAT", "MAP02.DAT", "MAP03.DAT"], ["MAP02.DAT"]), [
      { label: "MAP01.DAT", value: "MAP01.DAT" },
      { label: "MAP02.DAT", value: "MAP02.DAT" },
      { label: "MAP02.DAT (edited)", value: "edited/MAP02.DAT" },
      { label: "MAP03.DAT", value: "MAP03.DAT" },
    ]);
  });

  it("does not offer an edited copy of a file that has no original", () => {
    assert.deepEqual(listSourceOptions(["GAME01.DAT"], ["GAME77.DAT"]), [{ label: "GAME01.DAT", value: "GAME01.DAT" }]);
  });
});

describe("parseSource", () => {
  it("splits a selector value into the file name and the edited flag", () => {
    assert.deepEqual(parseSource("MAP01.DAT"), { name: "MAP01.DAT", isEdited: false });
    assert.deepEqual(parseSource("edited/GAME01.DAT"), { name: "GAME01.DAT", isEdited: true });
  });
});

describe("editedSource", () => {
  it("gives the selector value of the edited copy of a file", () => {
    assert.equal(editedSource("MAP07.DAT"), "edited/MAP07.DAT");
  });
});
