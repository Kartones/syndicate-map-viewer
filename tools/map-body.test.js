import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "../entities/map.js";
import { serializeMap } from "../parsers/map-writer.js";
import { MAX_MAP_BYTES, isMapBody } from "./map-body.js";

const COLUMN_COUNT = 12288;
const FIRST_OFFSET_POSITION = 12;
const LAST_OFFSET_POSITION = 49160;

const createMapBody = () => serializeMap(new Map(128, 12, 96, Array.from({ length: COLUMN_COUNT }, () => Array(12).fill(6))));

const withUint32 = (bytes, position, value) => {
  const copy = Uint8Array.from(bytes);

  new DataView(copy.buffer).setUint32(position, value, true);

  return copy;
};

describe("isMapBody", () => {
  it("accepts the smallest map, where all columns share one stack", () => {
    const body = createMapBody();

    assert.equal(body.length, 49176);
    assert.equal(isMapBody(body), true);
  });

  it("rejects an empty body and a body that ends before the end of the offset table", () => {
    const body = createMapBody();

    assert.deepEqual([0, 1, 11, 12, 49163].map((size) => isMapBody(body.slice(0, size))), [false, false, false, false, false]);
  });

  it("rejects a header with other sizes", () => {
    const body = createMapBody();

    assert.equal(isMapBody(withUint32(body, 0, 127)), false);
    assert.equal(isMapBody(withUint32(body, 4, 128)), false);
    assert.equal(isMapBody(withUint32(body, 8, 13)), false);
  });

  it("accepts an offset of the last whole stack and rejects one byte more", () => {
    const body = new Uint8Array(49188);

    body.set(createMapBody());

    assert.equal(isMapBody(withUint32(body, LAST_OFFSET_POSITION, 49164)), true);
    assert.equal(isMapBody(withUint32(body, LAST_OFFSET_POSITION, 49165)), false);
  });

  it("rejects an offset into the table, and an offset that is negative as a signed number", () => {
    const body = createMapBody();

    assert.equal(isMapBody(withUint32(body, FIRST_OFFSET_POSITION, 49151)), false);
    assert.equal(isMapBody(withUint32(body, FIRST_OFFSET_POSITION, 0xffffffff)), false);
  });

  it("rejects a map that lost its last byte", () => {
    assert.equal(isMapBody(createMapBody().slice(0, -1)), false);
  });
});

describe("MAX_MAP_BYTES", () => {
  it("is the size of a map where no two columns share a stack", () => {
    assert.equal(MAX_MAP_BYTES, 196620);
  });
});
