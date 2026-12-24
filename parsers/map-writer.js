import { assert } from "../utils/assert.js";
import { writeUint32LE } from "./binary.js";

const DWORD_SIZE = 4;
const X_SIZE_OFFSET = 0;
const Z_SIZE_OFFSET = 4;
const Y_SIZE_OFFSET = 8;
const HEADER_SIZE = 12;
const MAX_TILE_NUMBER = 255;
const STACK_KEY_SEPARATOR = ",";

const isTileNumber = (value) => Number.isInteger(value) && value >= 0 && value <= MAX_TILE_NUMBER;

const assertStack = (stack, ySize) => {
  assert(stack.length === ySize, `Expected a stack of ${ySize} levels, got ${stack.length}`);
  assert(stack.every(isTileNumber), `Expected each tile number to be a byte, got ${stack}`);
};

/*
  The game files store each different stack one time, in the order of the first column that uses it,
  and the columns with an equal stack share its offset
*/
const dedupeStacks = (tilesData, ySize) => {
  const indexByKey = new Map();
  const stacks = [];

  const columnStackIndexes = tilesData.map((stack) => {
    assertStack(stack, ySize);

    const key = stack.join(STACK_KEY_SEPARATOR);

    if (!indexByKey.has(key)) {
      indexByKey.set(key, stacks.push(stack) - 1);
    }

    return indexByKey.get(key);
  });

  return { stacks, columnStackIndexes };
};

const writeHeader = (bytes, map) => {
  writeUint32LE(bytes, X_SIZE_OFFSET, map.xSize);
  writeUint32LE(bytes, Z_SIZE_OFFSET, map.zSize);
  writeUint32LE(bytes, Y_SIZE_OFFSET, map.ySize);
};

/*
  Inverse of parseMap: returns the bytes of a MAPxx.DAT file.
  The offsets of the table do not count the 12 bytes of the header.
*/
export const serializeMap = (map) => {
  const { stacks, columnStackIndexes } = dedupeStacks(map.tilesData, map.ySize);
  const tableSize = columnStackIndexes.length * DWORD_SIZE;
  const bytes = new Uint8Array(HEADER_SIZE + tableSize + stacks.length * map.ySize);

  writeHeader(bytes, map);

  columnStackIndexes.forEach((stackIndex, columnIndex) =>
    writeUint32LE(bytes, HEADER_SIZE + columnIndex * DWORD_SIZE, tableSize + stackIndex * map.ySize)
  );
  stacks.forEach((stack, stackIndex) => bytes.set(stack, HEADER_SIZE + tableSize + stackIndex * map.ySize));

  return bytes;
};
