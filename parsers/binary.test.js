import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { readUint32LE, writeUint32LE } from "./binary.js";

describe("readUint32LE", () => {
  it("reads a little endian dword at the given offset", () => {
    const bytes = new Uint8Array([0xff, 0x78, 0x56, 0x34, 0x12]);

    assert.equal(readUint32LE(bytes, 1), 0x12345678);
  });

  it("returns an unsigned value when the highest bit is set", () => {
    const bytes = new Uint8Array([0x01, 0x00, 0x00, 0x80]);

    assert.equal(readUint32LE(bytes, 0), 0x80000001);
  });
});

describe("writeUint32LE", () => {
  it("writes a little endian dword at the given offset and leaves the other bytes", () => {
    const bytes = new Uint8Array([0xaa, 0, 0, 0, 0, 0xbb]);

    writeUint32LE(bytes, 1, 0x80345678);

    assert.deepEqual([...bytes], [0xaa, 0x78, 0x56, 0x34, 0x80, 0xbb]);
  });
});
