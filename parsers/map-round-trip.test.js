import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { DATA_FOLDER } from "../constants.js";
import { parseMap } from "./map-parser.js";
import { serializeMap } from "./map-writer.js";
import { decompressRnc } from "./rnc-decompressor.js";

const DATA_PATH = join(import.meta.dirname, "..", DATA_FOLDER);
const MAP_FILE_PATTERN = /^MAP\d+\.DAT$/;

const listMapFiles = () =>
  existsSync(DATA_PATH) ? readdirSync(DATA_PATH).filter((name) => MAP_FILE_PATTERN.test(name)).sort() : [];

const mapFiles = listMapFiles();

describe("serializeMap on the game files", { skip: mapFiles.length === 0 && "no MAPxx.DAT file in the data folder" }, () => {
  mapFiles.forEach((name) => {
    it(`writes ${name} back with the same bytes`, () => {
      const original = decompressRnc(new Uint8Array(readFileSync(join(DATA_PATH, name))));
      const written = serializeMap(parseMap(original));

      assert.equal(written.length, original.length);
      assert.equal(Buffer.compare(written, original), 0);
    });
  });
});
