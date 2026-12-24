import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { editorActionForKey } from "./shortcuts.js";

const NO_MODIFIERS = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
const press = (key, modifiers = {}) => editorActionForKey({ ...NO_MODIFIERS, key, ...modifiers });

describe("editorActionForKey", () => {
  it("selects a tool with its letter, in lower or upper case", () => {
    assert.deepEqual(["i", "p", "s", "e", "d", "P"].map((key) => press(key)), [
      { type: "tool", tool: "inspect" },
      { type: "tool", tool: "paint" },
      { type: "tool", tool: "stack" },
      { type: "tool", tool: "erase" },
      { type: "tool", tool: "eyedropper" },
      { type: "tool", tool: "paint" },
    ]);
  });

  it("moves the level slice with the square brackets", () => {
    assert.deepEqual(press("["), { type: "level-down" });
    assert.deepEqual(press("]"), { type: "level-up" });
  });

  it("undoes with Ctrl or Cmd + Z and redoes with Shift added or with Ctrl + Y", () => {
    assert.deepEqual(press("z", { ctrlKey: true }), { type: "undo" });
    assert.deepEqual(press("z", { metaKey: true }), { type: "undo" });
    assert.deepEqual(press("Z", { ctrlKey: true, shiftKey: true }), { type: "redo" });
    assert.deepEqual(press("Z", { metaKey: true, shiftKey: true }), { type: "redo" });
    assert.deepEqual(press("y", { ctrlKey: true }), { type: "redo" });
  });

  it("saves with Ctrl or Cmd + S and does not select the stack tool then", () => {
    assert.deepEqual(press("s", { ctrlKey: true }), { type: "save" });
    assert.deepEqual(press("s", { metaKey: true }), { type: "save" });
  });

  it("ignores the other keys and each key with Alt", () => {
    assert.equal(press("q"), null);
    assert.equal(press("z"), null);
    assert.equal(press("p", { ctrlKey: true }), null);
    assert.equal(press("p", { altKey: true }), null);
    assert.equal(press("z", { ctrlKey: true, altKey: true }), null);
    assert.equal(press("[", { metaKey: true }), null);
  });
});
