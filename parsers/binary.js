export const readUint32LE = (bytes, offset) =>
  ((bytes[offset + 3] << 24) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 1] << 8) |
    bytes[offset]) >>>
  0;
