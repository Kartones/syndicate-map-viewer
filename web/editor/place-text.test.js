import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parsePlaceText } from "./place-text.js";

describe("parsePlaceText", () => {
  it("reads three whole numbers with a comma or a space between them", () => {
    ["71, 40, 2", "71,40,2", "71 40 2", "  71 , 40  2 ", "71,40 2"].forEach((text) =>
      assert.deepEqual(parsePlaceText(text), { x: 71, z: 40, level: 2 }, text)
    );
  });

  it("gives a null level for two numbers", () => {
    ["71, 40", "71 40", " 71,40 "].forEach((text) => assert.deepEqual(parsePlaceText(text), { x: 71, z: 40, level: null }, text));
  });

  it("gives null for each other text", () => {
    ["", "71", "7140", "71,", "71,,40", ",71,40", "71,40,", "71,40,2,1", "-1,5", "1.5,2", "a,b", "71;40"].forEach((text) =>
      assert.equal(parsePlaceText(text), null, text)
    );
  });
});
