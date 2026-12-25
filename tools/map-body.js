import { readUint32LE } from "../parsers/binary.js";
import { DWORD_SIZE, HEADER_SIZE, X_SIZE_OFFSET, Y_SIZE_OFFSET, Z_SIZE_OFFSET } from "../parsers/map-format.js";

const MAP_X_SIZE = 128;
const MAP_Z_SIZE = 96;
const MAP_Y_SIZE = 12;
const COLUMN_COUNT = MAP_X_SIZE * MAP_Z_SIZE;
const OFFSET_TABLE_BYTES = COLUMN_COUNT * DWORD_SIZE;
const FIRST_STACK_POSITION = HEADER_SIZE + OFFSET_TABLE_BYTES;

// The size of a map where no two columns share a stack
export const MAX_MAP_BYTES = FIRST_STACK_POSITION + COLUMN_COUNT * MAP_Y_SIZE;

const hasMapSizes = (bytes) =>
  readUint32LE(bytes, X_SIZE_OFFSET) === MAP_X_SIZE &&
  readUint32LE(bytes, Z_SIZE_OFFSET) === MAP_Z_SIZE &&
  readUint32LE(bytes, Y_SIZE_OFFSET) === MAP_Y_SIZE;

const isStackInside = (bytes, columnIndex) => {
  const position = HEADER_SIZE + readUint32LE(bytes, HEADER_SIZE + columnIndex * DWORD_SIZE);

  return position >= FIRST_STACK_POSITION && position + MAP_Y_SIZE <= bytes.length;
};

const areStacksInside = (bytes) => {
  for (let columnIndex = 0; columnIndex < COLUMN_COUNT; columnIndex++) {
    if (!isStackInside(bytes, columnIndex)) {
      return false;
    }
  }

  return true;
};

/*
  True when the bytes are a MAPxx.DAT file of the game sizes, and each column has its whole stack after the offset table
*/
export const isMapBody = (bytes) => bytes.length >= FIRST_STACK_POSITION && hasMapSizes(bytes) && areStacksInside(bytes);
