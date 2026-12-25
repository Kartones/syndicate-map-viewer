/*
  Builders for the tests of the level files. The offsets are literals on purpose: the tests must not follow a wrong
  constant of the code.
*/
export const GAME_FILE_SIZE = 116010;

export const pedestrianAt = (slot) => 32776 + slot * 92;
export const vehicleAt = (slot) => 56328 + slot * 42;
export const objectAt = (slot) => 59016 + slot * 30;
export const weaponAt = (slot) => 71016 + slot * 36;

// A link is a file offset minus 32774
export const linkTo = (offset) => (offset === 0 ? 0 : offset - 32774);

export const tableEntryAt = (column, row) => 6 + (row * 128 + column) * 2;

export const readUint16 = (bytes, position) => bytes[position] | (bytes[position + 1] << 8);

export const writeUint16 = (bytes, position, value) => {
  bytes[position] = value & 0xff;
  bytes[position + 1] = value >> 8;
};

export const buildEmptyLevel = () => new Uint8Array(GAME_FILE_SIZE);

/*
  Writes the entities at the given offsets as the list of one tile, in that order, at the centre of the tile and
  at altitude 128. types gives the type byte of each one.
*/
export const placeList = (bytes, column, row, offsets, types) => {
  offsets.forEach((offset, position) => {
    writeUint16(bytes, offset, linkTo(offsets[position + 1] ?? 0));
    writeUint16(bytes, offset + 2, linkTo(offsets[position - 1] ?? 0));
    writeUint16(bytes, offset + 4, column * 256 + 128);
    writeUint16(bytes, offset + 6, row * 256 + 128);
    writeUint16(bytes, offset + 8, 128);
    bytes[offset + 24] = types[position];
  });
  writeUint16(bytes, tableEntryAt(column, row), linkTo(offsets[0]));

  return bytes;
};

export const listChangedPositions = (before, after) =>
  before.keys().filter((position) => before[position] !== after[position]).toArray();
