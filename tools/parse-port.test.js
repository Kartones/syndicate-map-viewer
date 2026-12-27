import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parsePort } from "./parse-port.js";

describe("parsePort", () => {
  it("returns the default port when the variable is not set or is empty", () => {
    assert.equal(parsePort(undefined), 8080);
    assert.equal(parsePort(""), 8080);
  });

  it("accepts the integers from 1 to 65535", () => {
    assert.deepEqual(["1", "8251", "65535"].map(parsePort), [1, 8251, 65535]);
  });

  it("rejects each other value with a message that names it", () => {
    ["0", "65536", "99999", "-1", "80.5", "abc", "8080x", "0x50", "1e3", " "].forEach((value) => {
      assert.throws(() => parsePort(value), { message: `PORT must be an integer from 1 to 65535, got "${value}"` });
    });
  });
});
