import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { parseMap } from "./map-parser.js";

const dword = (value) => [value & 0xff, (value >> 8) & 0xff, 0, 0];

// x=2, z=2, y=3. Offsets are relative to the end of the 12 byte header,
// and columns are deliberately stored out of order in the file.
const buildMapBytes = () =>
  new Uint8Array([
    ...dword(2),
    ...dword(2),
    ...dword(3),
    ...dword(25),
    ...dword(16),
    ...dword(22),
    ...dword(19),
    10, 11, 12,
    40, 41, 42,
    30, 31, 32,
    20, 21, 22,
  ]);

describe("parseMap", () => {
  it("reads the sizes in file order x, z, y", () => {
    const map = parseMap(buildMapBytes());

    assert.deepEqual([map.xSize, map.ySize, map.zSize], [2, 3, 2]);
  });

  it("resolves each column stack through the offset array, skipping the header", () => {
    const map = parseMap(buildMapBytes());

    assert.deepEqual(map.tilesData, [
      [20, 21, 22],
      [10, 11, 12],
      [30, 31, 32],
      [40, 41, 42],
    ]);
  });

  it("indexes columns as x + z * xSize on a non square map", () => {
    const bytes = new Uint8Array([
      ...dword(3),
      ...dword(1),
      ...dword(1),
      ...dword(14),
      ...dword(13),
      ...dword(12),
      7, 8, 9,
    ]);

    const map = parseMap(bytes);

    assert.deepEqual([map.xSize, map.ySize, map.zSize], [3, 1, 1]);
    assert.deepEqual(map.tilesData, [[9], [8], [7]]);
  });

  it("gives each column its own stack array when two columns share one stored stack", () => {
    const bytes = new Uint8Array([...dword(2), ...dword(1), ...dword(2), ...dword(8), ...dword(8), 5, 6]);

    const map = parseMap(bytes);

    assert.deepEqual(map.tilesData, [[5, 6], [5, 6]]);
    assert.notEqual(map.tilesData[0], map.tilesData[1]);
  });
});

describe("parseMap on damaged bytes", () => {
  const dword32 = (value) => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, value >>> 24];

  it("refuses a file that is shorter than the header", () => {
    assert.throws(() => parseMap(new Uint8Array(0)), /header of 12 bytes, got 0 bytes/);
    assert.throws(() => parseMap(new Uint8Array(11)), /header of 12 bytes, got 11 bytes/);
  });

  it("refuses at once a header with sizes that do not fit in the file", () => {
    const start = performance.now();

    assert.throws(() => parseMap(new Uint8Array(200).fill(0xff)), /offset table/);
    assert.throws(() => parseMap(new Uint8Array([...dword32(0xffffffff), ...dword32(1), ...dword32(1), 0, 0, 0, 0])), /offset table/);
    assert.throws(() => parseMap(new Uint8Array([...dword32(1), ...dword32(1), ...dword32(0xffffffff), 4, 0, 0, 0, 7])), /column 0/);
    assert.ok(performance.now() - start < 1000);
  });

  it("refuses a size of 0", () => {
    [[0, 1, 1], [1, 0, 1], [1, 1, 0]].forEach((sizes) =>
      assert.throws(() => parseMap(new Uint8Array([...sizes.flatMap(dword32), 4, 0, 0, 0, 7])), /sizes above 0/)
    );
  });

  it("refuses an offset table that the file cuts, and accepts one that ends with its last stack", () => {
    assert.throws(() => parseMap(buildMapBytes().subarray(0, 27)), /offset table/);
    assert.throws(() => parseMap(buildMapBytes().subarray(0, 39)), /column 0/);
    assert.doesNotThrow(() => parseMap(buildMapBytes()));
  });

  it("refuses a column whose stack does not end inside the file, also when the offset is near 4294967295", () => {
    const withOffset = (offset) => new Uint8Array([...dword32(1), ...dword32(1), ...dword32(2), ...dword32(offset), 5, 6]);

    assert.deepEqual(parseMap(withOffset(4)).tilesData, [[5, 6]]);
    assert.throws(() => parseMap(withOffset(5)), /column 0/);
    assert.throws(() => parseMap(withOffset(0xffffffff)), /column 0/);
  });
});
