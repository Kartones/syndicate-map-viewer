import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { isPointerClick } from "./focus-return.js";

describe("isPointerClick", () => {
  it("is true for a click of a mouse, a finger or a pen", () => {
    assert.equal(isPointerClick({ detail: 1, pointerType: "mouse" }), true);
    assert.equal(isPointerClick({ detail: 2, pointerType: "mouse" }), true);
    assert.equal(isPointerClick({ detail: 0, pointerType: "touch" }), true);
  });

  it("is true for a pointer click in a browser that gives no pointer type", () => {
    assert.equal(isPointerClick({ detail: 1 }), true);
  });

  it("is false for the click that Enter or Space makes on a focused button", () => {
    assert.equal(isPointerClick({ detail: 0, pointerType: "" }), false);
    assert.equal(isPointerClick({ detail: 0 }), false);
  });
});
