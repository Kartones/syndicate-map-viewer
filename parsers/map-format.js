/*
  The layout of a MAPxx.DAT file, for the parser and the writer: three sizes of 4 bytes (x, z, y), then one offset of
  4 bytes for each column, then the stacks. An offset does not count the header.
*/
export const DWORD_SIZE = 4;
export const X_SIZE_OFFSET = 0;
export const Z_SIZE_OFFSET = 4;
export const Y_SIZE_OFFSET = 8;
export const HEADER_SIZE = 12;
