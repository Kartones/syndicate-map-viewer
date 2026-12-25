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

/*
  Writes the pedestrians of the given slots as the list of one tile and makes each one an agent: group 2 at +28.
  The check of a level wants an agent in each of the slots 0 to 7.
*/
export const placeAgents = (bytes, column, row, slots) => {
  placeList(bytes, column, row, slots.map(pedestrianAt), slots.map(() => 1));
  slots.forEach((slot) => { bytes[pedestrianAt(slot) + 28] = 2; });

  return bytes;
};

/*
  The file offsets of the entities of a tile, in list order: the table entry names the first one, and each entity
  starts with the link to the next one
*/
export const readTileList = (bytes, column, row) => {
  const offsets = [];
  let link = readUint16(bytes, tableEntryAt(column, row));

  while (link !== 0 && !offsets.includes(link + 32774)) {
    offsets.push(link + 32774);
    link = readUint16(bytes, link + 32774);
  }

  return offsets;
};

export const listChangedPositions = (before, after) =>
  before.keys().filter((position) => before[position] !== after[position]).toArray();

/*
  Makes the weapons at weaponOffsets the inventory of the pedestrian at pedestrianOffset, in that order:
  the pedestrian names the first weapon (+58), each weapon names the next one (+28), the one before it or the
  pedestrian (+30) and its owner (+32)
*/
export const armPedestrian = (bytes, pedestrianOffset, weaponOffsets) => {
  writeUint16(bytes, pedestrianOffset + 58, linkTo(weaponOffsets[0] ?? 0));
  weaponOffsets.forEach((offset, position) => {
    writeUint16(bytes, offset + 28, linkTo(weaponOffsets[position + 1] ?? 0));
    writeUint16(bytes, offset + 30, linkTo(weaponOffsets[position - 1] ?? pedestrianOffset));
    writeUint16(bytes, offset + 32, linkTo(pedestrianOffset));
  });

  return bytes;
};

/*
  Writes entry index of the scenario array, which starts at 97128 and has 8 bytes for each entry.
  next is an offset in bytes from the start of the array and link is a link to an entity.
*/
export const writeScriptStep = (bytes, index, { next = 0, link = 0, x = 0, z = 0, level = 0, type }) => {
  const offset = 97128 + index * 8;

  writeUint16(bytes, offset, next);
  writeUint16(bytes, offset + 2, link);
  bytes[offset + 4] = x;
  bytes[offset + 5] = z;
  bytes[offset + 6] = level;
  bytes[offset + 7] = type;

  return bytes;
};
