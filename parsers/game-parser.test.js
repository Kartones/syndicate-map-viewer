import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { mapFileName, parseGame } from "./game-parser.js";

// File layout, written here as literals on purpose: the tests must not follow a wrong constant of the parser
const GAME_FILE_SIZE = 116010;
const MAP_NUMBER_POSITION = 113960;
const PEDESTRIANS = { position: 32776, entrySize: 92 };
const VEHICLES = { position: 56328, entrySize: 42 };
const OBJECTS = { position: 59016, entrySize: 30 };
const WEAPONS = { position: 71016, entrySize: 36 };

const writeUint16 = (bytes, position, value) => {
  bytes[position] = value & 0xff;
  bytes[position + 1] = value >> 8;
};

const writeEntity = (bytes, array, slot, fields) => {
  const base = array.position + slot * array.entrySize;

  writeUint16(bytes, base + 4, fields.tileI ?? 0);
  writeUint16(bytes, base + 6, fields.tileJ ?? 0);
  writeUint16(bytes, base + 8, fields.tileK ?? 0);
  bytes[base + 10] = fields.flags ?? 0;
  writeUint16(bytes, base + 14, fields.baseAnim ?? 0);
  writeUint16(bytes, base + 16, fields.currentFrame ?? 0);
  writeUint16(bytes, base + 18, fields.currentAnim ?? 0);
  bytes[base + 24] = fields.type;
  bytes[base + 25] = fields.subtype ?? 0;
  writeUint16(bytes, base + 26, fields.orientation ?? 0);
  writeUint16(bytes, base + 32, fields.ownerOffset ?? 0);
};

const buildGameBytes = () => new Uint8Array(GAME_FILE_SIZE);

const summarize = (entities) => entities.map(({ index, kind, currentFrame }) => [index, kind, currentFrame]);

describe("parseGame", () => {
  it("reads the map number at byte 113960", () => {
    const bytes = buildGameBytes();
    bytes[113960] = 54;

    assert.equal(parseGame(bytes).mapNumber, 54);
  });

  it("returns no entities when every slot is unused", () => {
    const game = parseGame(buildGameBytes());

    assert.deepEqual(
      [game.pedestrians, game.vehicles, game.objects, game.weapons],
      [[], [], [], []]
    );
  });

  it("finds a pedestrian in the last slot through its type byte", () => {
    const bytes = buildGameBytes();
    bytes[32776 + 255 * 92 + 24] = 1;
    writeUint16(bytes, 32776 + 255 * 92 + 16, 382);

    assert.deepEqual(summarize(parseGame(bytes).pedestrians), [[255, "pedestrian", 382]]);
  });

  it("reads the group of a pedestrian at byte 28 of its slot, and gives no group to the other kinds", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, PEDESTRIANS, 3, { type: 1 });
    writeEntity(bytes, VEHICLES, 0, { type: 2 });
    bytes[32776 + 3 * 92 + 28] = 8;
    bytes[56328 + 28] = 8;

    const game = parseGame(bytes);

    assert.equal(game.pedestrians[0].group, 8);
    assert.equal("group" in game.vehicles[0], false);
  });

  it("reads the vehicles from byte 56328 in entries of 42 bytes", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, VEHICLES, 0, { type: 2, currentFrame: 21 });
    writeEntity(bytes, VEHICLES, 63, { type: 2, currentFrame: 22 });

    assert.deepEqual(summarize(parseGame(bytes).vehicles), [[0, "vehicle", 21], [63, "vehicle", 22]]);
  });

  it("reads the objects from byte 59016 in entries of 30 bytes", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, OBJECTS, 0, { type: 5, currentFrame: 31 });
    writeEntity(bytes, OBJECTS, 399, { type: 5, currentFrame: 32 });

    assert.deepEqual(summarize(parseGame(bytes).objects), [[0, "object", 31], [399, "object", 32]]);
  });

  it("reads the weapons from byte 71016 in entries of 36 bytes", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, WEAPONS, 0, { type: 4, currentFrame: 41 });
    writeEntity(bytes, WEAPONS, 511, { type: 4, currentFrame: 42 });

    assert.deepEqual(summarize(parseGame(bytes).weapons), [[0, "weapon", 41], [511, "weapon", 42]]);
  });

  it("does not read a slot of one array as a slot of another", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, PEDESTRIANS, 255, { type: 1 });
    writeEntity(bytes, VEHICLES, 63, { type: 2 });
    writeEntity(bytes, OBJECTS, 399, { type: 5 });
    writeEntity(bytes, WEAPONS, 511, { type: 4 });

    const game = parseGame(bytes);

    assert.deepEqual(
      [game.pedestrians.length, game.vehicles.length, game.objects.length, game.weapons.length],
      [1, 1, 1, 1]
    );
  });

  it("reads the common header of a used slot", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, VEHICLES, 3, {
      type: 2,
      subtype: 13,
      tileI: 15496,
      tileJ: 9144,
      tileK: 256,
      flags: 5,
      baseAnim: 0x0123,
      currentFrame: 1683,
      currentAnim: 0x0456,
      orientation: 0x80,
    });

    assert.deepEqual(parseGame(bytes).vehicles, [
      {
        index: 3,
        kind: "vehicle",
        tileI: 15496,
        tileJ: 9144,
        tileK: 256,
        flags: 5,
        baseAnim: 0x0123,
        currentFrame: 1683,
        currentAnim: 0x0456,
        subtype: 13,
        orientation: 0x80,
      },
    ]);
  });

  it("skips unused slots between used ones", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, OBJECTS, 0, { type: 5 });
    writeEntity(bytes, OBJECTS, 1, { type: 0, currentFrame: 99 });
    writeEntity(bytes, OBJECTS, 2, { type: 5 });

    assert.deepEqual(parseGame(bytes).objects.map(({ index }) => index), [0, 2]);
  });

  it("reads the owner offset of weapons only", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, WEAPONS, 0, { type: 4, ownerOffset: 0x8092 });
    writeEntity(bytes, WEAPONS, 1, { type: 4 });
    writeEntity(bytes, PEDESTRIANS, 0, { type: 1, ownerOffset: 0x1234 });

    const game = parseGame(bytes);

    assert.deepEqual(game.weapons.map(({ ownerOffset }) => ownerOffset), [0x8092, 0]);
    assert.equal("ownerOffset" in game.pedestrians[0], false);
  });

  it("returns frozen entities", () => {
    const bytes = buildGameBytes();
    writeEntity(bytes, PEDESTRIANS, 0, { type: 1 });

    assert.ok(Object.isFrozen(parseGame(bytes).pedestrians[0]));
  });

  it("parses bytes that are a view with an offset into a larger buffer", () => {
    const viewOffset = 7;
    const buffer = new Uint8Array(viewOffset + GAME_FILE_SIZE).fill(0xff, 0, viewOffset);
    const bytes = buffer.subarray(viewOffset);
    bytes[MAP_NUMBER_POSITION] = 9;
    writeEntity(bytes, OBJECTS, 5, { type: 5, tileI: 18900, currentFrame: 4718 });

    const game = parseGame(bytes);

    assert.equal(game.mapNumber, 9);
    assert.deepEqual(game.objects.map(({ index, tileI, currentFrame }) => [index, tileI, currentFrame]), [[5, 18900, 4718]]);
  });

  it("accepts a file of 116010 bytes only", () => {
    assert.doesNotThrow(() => parseGame(new Uint8Array(116010)));
    [0, 113970, 116009, 116011].forEach((size) =>
      assert.throws(() => parseGame(new Uint8Array(size)), { message: `Expected a GAME file of 116010 bytes, got ${size}` })
    );
  });
});

describe("mapFileName", () => {
  it("pads the map number to two digits", () => {
    assert.equal(mapFileName(1), "MAP01.DAT");
    assert.equal(mapFileName(54), "MAP54.DAT");
  });
});
