import {
  NUM_TILES,
  NUM_SUBTILES,
  OFFSET_ARRAY_LAST_OFFSET,
} from "../constants.js";
import { readTile } from "../entities/tile.js";
import { readUint32LE } from "./binary.js";

const DWORD_SIZE = 4;
const BLANK_SUBTILE_OFFSET = 0;

/*
  The first 6144 bytes of hblk01.dat is the offset array. This is a vector of 1536 dwords (6 per tile,
  one for each subtile, for all of the 256 tiles, stored in little endian format),
  where each offset points to the absolute position within HBLK01.DAT where the corresponding subtile is stored.
  If a subtile offset points to a position below the first 6144 bytes then that subtile is simply taken to be blank.
*/
export const parseTilesOffsetArray = (bytes) => {
  const offsetArray = new Uint32Array(NUM_SUBTILES);

  for (let index = 0; index < NUM_SUBTILES; index++) {
    const offset = readUint32LE(bytes, index * DWORD_SIZE);

    offsetArray[index] =
      offset < OFFSET_ARRAY_LAST_OFFSET ? BLANK_SUBTILE_OFFSET : offset;
  }

  return offsetArray;
};

export const parseTiles = (bytes) => {
  const offsetArray = parseTilesOffsetArray(bytes);

  const tiles = new Array(NUM_TILES);
  for (let tileNum = 0; tileNum < NUM_TILES; tileNum++) {
    tiles[tileNum] = readTile(tileNum, offsetArray, bytes);
  }

  return tiles;
};
