import { Map } from "../entities/map.js";
import { assert } from "../utils/assert.js";
import { readUint32LE } from "./binary.js";
import { DWORD_SIZE, HEADER_SIZE, X_SIZE_OFFSET, Y_SIZE_OFFSET, Z_SIZE_OFFSET } from "./map-format.js";

const readSizes = (bytes) => {
  assert(bytes.length >= HEADER_SIZE, `Expected a MAP file with a header of ${HEADER_SIZE} bytes, got ${bytes.length} bytes`);

  const [xSize, ySize, zSize] = [X_SIZE_OFFSET, Y_SIZE_OFFSET, Z_SIZE_OFFSET].map((offset) => readUint32LE(bytes, offset));

  assert(xSize > 0 && ySize > 0 && zSize > 0, `Expected a MAP file with sizes above 0, got ${xSize} x ${zSize} x ${ySize}`);

  return { xSize, ySize, zSize };
};

const assertOffsetTable = (bytes, columns) => {
  const tableEnd = HEADER_SIZE + columns * DWORD_SIZE;

  assert(tableEnd <= bytes.length, `Expected a MAP file with an offset table that ends at byte ${tableEnd}, got ${bytes.length} bytes`);
};

// because offsets implicitly skip the map dimensions (why is not consistent with HBLK01 offset array?)
const readColumnOffset = (bytes, column) => readUint32LE(bytes, HEADER_SIZE + column * DWORD_SIZE) + HEADER_SIZE;

const parseColumnOffsets = (bytes, columns, ySize) =>
  Array.from({ length: columns }, (_, column) => {
    const offset = readColumnOffset(bytes, column);

    assert(offset + ySize <= bytes.length, `The stack of column ${column} ends at byte ${offset + ySize} of a MAP file of ${bytes.length} bytes`);

    return offset;
  });

const parseColumn = (bytes, columnOffset, ySize) =>
  Array.from({ length: ySize }, (_, y) => bytes[columnOffset + y]);

/*
  Map file contains:
  DWord x tiles count (horizontal position)
  DWord y tiles count ("altitude"/stacking)
  DWord z tiles count (vertical position)
  DWord tiles offset array (offset in file)
  Byte tile data, grouped per ySize (stacking)
*/
export const parseMap = (bytes) => {
  const { xSize, ySize, zSize } = readSizes(bytes);
  const columns = xSize * zSize;

  assertOffsetTable(bytes, columns);

  const tilesData = parseColumnOffsets(bytes, columns, ySize).map((columnOffset) => parseColumn(bytes, columnOffset, ySize));

  return new Map(xSize, ySize, zSize, tilesData);
};
