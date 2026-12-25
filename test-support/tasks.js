import { writeUint16 } from "./game-level.js";

/*
  Builders for the tests of the task records. The offsets are literals on purpose: the records start at 114090 and
  have 15 bytes each.
*/
export const taskAt = (index) => 114090 + index * 15;

/*
  Writes one task record: the next and the previous index, the count, the player, the flags, the kind, the second
  kind and the three numbers
*/
export const writeTask = (bytes, index, { next = 0, prev = 0, count = 0, player = 255, flags = 0, kind = 0, second = 0, a = 0, b = 0, c = 0 }) => {
  const offset = taskAt(index);

  writeUint16(bytes, offset, next);
  writeUint16(bytes, offset + 2, prev);
  bytes[offset + 4] = count;
  bytes[offset + 5] = player;
  bytes[offset + 6] = flags;
  bytes[offset + 7] = kind;
  bytes[offset + 8] = second;
  writeUint16(bytes, offset + 9, a);
  writeUint16(bytes, offset + 11, b);
  writeUint16(bytes, offset + 13, c);

  return bytes;
};

/*
  Writes the orders as one list in the records of the given indexes, in that order, for one player
*/
export const writeTaskList = (bytes, indexes, player, orders) => {
  indexes.forEach((index, position) =>
    writeTask(bytes, index, { ...orders[position], player, next: indexes[position + 1] ?? 0, prev: indexes[position - 1] ?? 0 })
  );

  return bytes;
};

// Gives each record from 1 to 127 that is all 0 the flag 64, like the free records of 46 of the 60 game files
export const flagFreeTasks = (bytes) => {
  for (let index = 1; index < 128; index += 1) {
    const offset = taskAt(index);

    if (bytes.subarray(offset, offset + 15).every((byte) => byte === 0)) {
      bytes[offset + 6] = 64;
    }
  }

  return bytes;
};

export const readTaskBytes = (bytes, index) => [...bytes.subarray(taskAt(index), taskAt(index) + 15)];
