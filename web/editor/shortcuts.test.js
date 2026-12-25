import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { describeKeyPress, editorActionForKey } from "./shortcuts.js";

const NO_MODIFIERS = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
const press = (key, modifiers = {}) => editorActionForKey({ ...NO_MODIFIERS, key, ...modifiers });

describe("editorActionForKey", () => {
  it("selects a tool with its letter, in lower or upper case", () => {
    assert.deepEqual(press("n"), { type: "tool", tool: "entities" });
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

  it("nudges the selected entity with the arrow keys, 32 units along a tile axis", () => {
    assert.deepEqual(press("ArrowRight"), { type: "entity-nudge", tileI: 32, tileJ: 0 });
    assert.deepEqual(press("ArrowLeft"), { type: "entity-nudge", tileI: -32, tileJ: 0 });
    assert.deepEqual(press("ArrowDown"), { type: "entity-nudge", tileI: 0, tileJ: 32 });
    assert.deepEqual(press("ArrowUp"), { type: "entity-nudge", tileI: 0, tileJ: -32 });
  });

  it("nudges by one whole tile with Shift", () => {
    assert.deepEqual(press("ArrowRight", { shiftKey: true }), { type: "entity-nudge", tileI: 256, tileJ: 0 });
    assert.deepEqual(press("ArrowUp", { shiftKey: true }), { type: "entity-nudge", tileI: 0, tileJ: -256 });
  });

  it("changes the altitude of the selected entity by one level with PageUp and PageDown", () => {
    assert.deepEqual(press("PageUp"), { type: "entity-raise", tileK: 128 });
    assert.deepEqual(press("PageDown"), { type: "entity-raise", tileK: -128 });
  });

  it("deletes the selected entity with Delete or Backspace and clears the selection with Escape", () => {
    assert.deepEqual(press("Delete"), { type: "entity-delete" });
    assert.deepEqual(press("Backspace"), { type: "entity-delete" });
    assert.deepEqual(press("Escape"), { type: "selection-clear" });
  });

  it("clones the selected entity with C and with Ctrl or Cmd + D, which does not select the eyedropper", () => {
    assert.deepEqual(press("c"), { type: "entity-clone" });
    assert.deepEqual(press("d", { ctrlKey: true }), { type: "entity-clone" });
    assert.deepEqual(press("d", { metaKey: true }), { type: "entity-clone" });
    assert.equal(press("c", { metaKey: true }), null);
  });

  it("does not use the entity keys with Ctrl or Cmd", () => {
    assert.equal(press("ArrowLeft", { metaKey: true }), null);
    assert.equal(press("Backspace", { ctrlKey: true }), null);
  });

  it("gives no tool, no clone and no delete with Shift", () => {
    const keys = ["C", "S", "P", "Delete", "Backspace"];

    assert.deepEqual(keys.map((key) => press(key, { shiftKey: true })), [null, null, null, null, null]);
    assert.deepEqual(press("Escape", { shiftKey: true }), { type: "selection-clear" });
  });

  it("clones and deletes one time while the key stays down, and the other keys repeat", () => {
    const repeats = [press("c", { repeat: true }), press("d", { ctrlKey: true, repeat: true }), press("Delete", { repeat: true }), press("Backspace", { repeat: true })];

    assert.deepEqual(repeats, [null, null, null, null]);
    assert.deepEqual(press("ArrowRight", { repeat: true }), { type: "entity-nudge", tileI: 32, tileJ: 0 });
    assert.deepEqual(press("z", { ctrlKey: true, repeat: true }), { type: "undo" });
  });
});

describe("describeKeyPress", () => {
  const describePress = (key, modifiers, isInField) => describeKeyPress({ ...NO_MODIFIERS, key, ...modifiers }, isInField);
  const NOT_OURS = { action: null, isEditorKey: false };

  it("gives only the save key to the editor in a form field", () => {
    assert.deepEqual(describePress("s", { ctrlKey: true }, true), { action: { type: "save" }, isEditorKey: true });
    assert.deepEqual(describePress("s", { metaKey: true }, true), { action: { type: "save" }, isEditorKey: true });
    assert.deepEqual(describePress("z", { ctrlKey: true }, true), NOT_OURS);
    assert.deepEqual(describePress("Z", { metaKey: true, shiftKey: true }, true), NOT_OURS);
    assert.deepEqual(describePress("y", { ctrlKey: true }, true), NOT_OURS);
    assert.deepEqual(describePress("d", { ctrlKey: true }, true), NOT_OURS);
    assert.deepEqual(["c", "Delete", "Escape", "ArrowUp"].map((key) => describePress(key, {}, true)), [NOT_OURS, NOT_OURS, NOT_OURS, NOT_OURS]);
  });

  it("gives each key of the editor outside a form field", () => {
    assert.deepEqual(describePress("z", { ctrlKey: true }, false), { action: { type: "undo" }, isEditorKey: true });
    assert.deepEqual(describePress("q", {}, false), NOT_OURS);
  });

  it("keeps an ignored repeat from the browser, because Ctrl + D makes a bookmark there", () => {
    assert.deepEqual(describePress("d", { ctrlKey: true, repeat: true }, false), { action: null, isEditorKey: true });
  });
});
