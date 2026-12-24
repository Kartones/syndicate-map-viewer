import { Map } from "../entities/map.js";
import { readUint32LE } from "./binary.js";

const DWORD_SIZE = 4;
const X_SIZE_OFFSET = 0;
const Z_SIZE_OFFSET = 4;
const Y_SIZE_OFFSET = 8;
const HEADER_SIZE = 12;

const parseColumnOffsets = (bytes, xSize, zSize) => {
  const columnOffsets = new Uint32Array(xSize * zSize);

  // first 12 bytes as are the dimensions of the map (already read)
  for (let index = 0; index < columnOffsets.length; index++) {
    // because offsets implicitly skip the map dimensions (why is not consistent with HBLK01 offset array?)
    columnOffsets[index] =
      readUint32LE(bytes, HEADER_SIZE + index * DWORD_SIZE) + HEADER_SIZE;
  }

  return columnOffsets;
};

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
  const xSize = readUint32LE(bytes, X_SIZE_OFFSET);
  const ySize = readUint32LE(bytes, Y_SIZE_OFFSET);
  const zSize = readUint32LE(bytes, Z_SIZE_OFFSET);

  const columnOffsets = parseColumnOffsets(bytes, xSize, zSize);
  const tilesData = Array.from(columnOffsets, (columnOffset) =>
    parseColumn(bytes, columnOffset, ySize)
  );

  return new Map(xSize, ySize, zSize, tilesData);
};
