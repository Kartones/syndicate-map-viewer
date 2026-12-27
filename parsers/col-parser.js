import { assert } from "../utils/assert.js";
import { NUM_TILES } from "../constants.js";

// Names from the libsyndicate documentation, indexed by type
const TILE_TYPE_NAMES = Object.freeze([
  "None",
  "SlopeSN",
  "SlopeNS",
  "SlopeEW",
  "SlopeWE",
  "Ground",
  "RoadSideEW",
  "RoadSideWE",
  "RoadSideSN",
  "RoadSideNS",
  "Wall",
  "RoadCurve",
  "HandrailLight",
  "Roof",
  "RoadPedCross",
  "RoadMark",
]);

/*
  COL01.DAT: one byte for each tile of HBLK01.DAT, the type of the tile
*/
export const parseTileTypes = (bytes) => {
  assert(bytes.length === NUM_TILES, `Expected a COL file of ${NUM_TILES} bytes, got ${bytes.length}`);

  return Array.from(bytes);
};

export const tileTypeName = (type) => TILE_TYPE_NAMES[type] ?? `Unknown (${type})`;
