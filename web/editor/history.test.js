import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { canRedo, canUndo, commit, createHistory, isDirty, markSaved, redo, undo } from "./history.js";

describe("history", () => {
  it("starts with nothing to undo or redo and no unsaved change", () => {
    const history = createHistory("a");

    assert.equal(history.present, "a");
    assert.deepEqual([canUndo(history), canRedo(history), isDirty(history)], [false, false, false]);
  });

  it("goes back and forward one committed state at a time", () => {
    const history = commit(commit(createHistory("a"), "b"), "c");

    const undone = undo(history);
    const undoneTwice = undo(undone);

    assert.equal(undone.present, "b");
    assert.equal(undoneTwice.present, "a");
    assert.equal(canUndo(undoneTwice), false);
    assert.equal(redo(undoneTwice).present, "b");
    assert.equal(redo(redo(undoneTwice)).present, "c");
    assert.equal(canRedo(redo(redo(undoneTwice))), false);
  });

  it("clears the redo states at a new commit", () => {
    const history = commit(undo(commit(createHistory("a"), "b")), "c");

    assert.equal(canRedo(history), false);
    assert.equal(redo(history), history);
    assert.equal(undo(history).present, "a");
  });

  it("ignores a commit of the present state, so a gesture without a change is not an undo step", () => {
    const history = commit(createHistory("a"), "b");

    assert.equal(commit(history, "b"), history);
  });

  it("returns the same history when there is nothing to undo or redo", () => {
    const history = createHistory("a");

    assert.equal(undo(history), history);
    assert.equal(redo(history), history);
  });

  it("does not change the history it receives", () => {
    const history = commit(createHistory("a"), "b");

    undo(history);
    commit(history, "c");

    assert.equal(history.present, "b");
    assert.equal(canUndo(history), true);
  });

  it("is dirty when the present state is not the saved state", () => {
    const edited = commit(createHistory("a"), "b");
    const saved = markSaved(edited, "b");

    assert.equal(isDirty(edited), true);
    assert.equal(isDirty(undo(edited)), false);
    assert.equal(isDirty(saved), false);
    assert.equal(isDirty(undo(saved)), true);
    assert.equal(isDirty(redo(undo(saved))), false);
    assert.equal(isDirty(commit(saved, "c")), true);
  });

  it("marks the state that was written, not a later state", () => {
    const history = commit(commit(createHistory("a"), "b"), "c");

    assert.equal(isDirty(markSaved(history, "b")), true);
    assert.equal(isDirty(undo(markSaved(history, "b"))), false);
  });

  it("keeps at most the given number of undo steps and drops the oldest", () => {
    const history = ["b", "c", "d"].reduce((current, state) => commit(current, state, 2), createHistory("a"));

    assert.equal(undo(undo(history)).present, "b");
    assert.equal(canUndo(undo(undo(history))), false);
  });
});
