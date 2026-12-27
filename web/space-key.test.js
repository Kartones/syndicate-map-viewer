import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { isSpaceDownAfter } from "./space-key.js";

const DOWN = "keydown";
const UP = "keyup";

describe("isSpaceDownAfter", () => {
  it("follows the key outside a form field", () => {
    assert.equal(isSpaceDownAfter(false, { type: DOWN, isInFormField: false }), true);
    assert.equal(isSpaceDownAfter(true, { type: UP, isInFormField: false }), false);
  });

  it("does not start when the user types a space in a form field", () => {
    assert.equal(isSpaceDownAfter(false, { type: DOWN, isInFormField: true }), false);
  });

  it("ends when the user releases the key in a form field that got the focus after the press", () => {
    assert.equal(isSpaceDownAfter(true, { type: UP, isInFormField: true }), false);
  });
});
