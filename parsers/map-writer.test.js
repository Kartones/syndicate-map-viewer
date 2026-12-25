import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map } from "../entities/map.js";
import { parseMap } from "./map-parser.js";
import { serializeMap } from "./map-writer.js";

describe("serializeMap", () => {
  it("writes the sizes in file order x, z, y, then the offset table, then the stacks", () => {
    const map = new Map(2, 3, 1, [
      [10, 11, 12],
      [20, 21, 22],
    ]);

    assert.deepEqual(
      [...serializeMap(map)],
      [2, 0, 0, 0, 1, 0, 0, 0, 3, 0, 0, 0, 8, 0, 0, 0, 11, 0, 0, 0, 10, 11, 12, 20, 21, 22]
    );
  });

  it("stores equal stacks one time, in the order of their first column", () => {
    const map = new Map(2, 3, 2, [
      [1, 2, 3],
      [4, 5, 6],
      [1, 2, 3],
      [7, 8, 9],
    ]);

    assert.deepEqual(
      [...serializeMap(map)],
      [
        2, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0,
        16, 0, 0, 0, 19, 0, 0, 0, 16, 0, 0, 0, 22, 0, 0, 0,
        1, 2, 3, 4, 5, 6, 7, 8, 9,
      ]
    );
  });

  it("does not confuse stacks whose numbers join to the same digits", () => {
    const map = new Map(2, 2, 1, [
      [1, 23],
      [12, 3],
    ]);

    assert.deepEqual([...serializeMap(map).slice(20)], [1, 23, 12, 3]);
  });

  it("writes offsets above 65535 with their four bytes", () => {
    const columns = Array.from({ length: 20000 }, () => [7]);
    const bytes = serializeMap(new Map(20000, 1, 1, columns));

    assert.equal(bytes.length, 80013);
    assert.deepEqual([...bytes.slice(0, 16)], [0x20, 0x4e, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0x80, 0x38, 0x01, 0]);
    assert.equal(bytes[80012], 7);
  });

  it("gives back the same columns when the result is parsed", () => {
    const columns = [[5, 0], [5, 0], [0, 9], [255, 1], [0, 9], [5, 0]];
    const parsed = parseMap(serializeMap(new Map(3, 2, 2, columns)));

    assert.deepEqual([parsed.xSize, parsed.ySize, parsed.zSize], [3, 2, 2]);
    assert.deepEqual(parsed.tilesData, columns);
  });

  it("rejects a stack with the wrong number of levels and a tile number that is not a byte", () => {
    assert.throws(() => serializeMap(new Map(1, 2, 1, [[1, 2, 3]])), /levels/);
    assert.throws(() => serializeMap(new Map(1, 1, 1, [[256]])), /tile number/);
    assert.throws(() => serializeMap(new Map(1, 1, 1, [[1.5]])), /tile number/);
  });
});
