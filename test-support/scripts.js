import { linkTo, pedestrianAt, placeList, writeScriptStep, writeUint16 } from "./game-level.js";

/*
  Builders for the tests of the script edits. The offsets are literals on purpose.
*/
export const stepAt = (index) => 97128 + index * 8;

export const readStepBytes = (bytes, index) => [...bytes.subarray(stepAt(index), stepAt(index) + 8)];

/*
  Writes a pedestrian that stands on the map at the centre of a tile: byte 10 = 4, status 0, speeds 32
*/
export const placeStandingPedestrian = (bytes, slot, column, row) => {
  const offset = pedestrianAt(slot);

  placeList(bytes, column, row, [offset], [1]);
  bytes[offset + 10] = 4;
  bytes[offset + 28] = 1;
  bytes[offset + 85] = 32;
  bytes[offset + 86] = 32;

  return bytes;
};

/*
  Writes the steps as a chain in the given entries and makes it the script of the pedestrian, with the status 1.
  steps is [{ index, type, link, x, z, level }]. current is the entry of the current step, the first one by default.
*/
export const giveScript = (bytes, slot, steps, current = steps[0].index) => {
  const offset = pedestrianAt(slot);

  steps.forEach(({ index, ...step }, order) => writeScriptStep(bytes, index, { ...step, next: (steps[order + 1]?.index ?? 0) * 8 }));
  writeUint16(bytes, offset + 40, steps[0].index * 8);
  writeUint16(bytes, offset + 38, current * 8);
  bytes[offset + 25] = 1;

  return bytes;
};

// Fills byte 5 of each entry that is not in use with the filler of a level file, like 20 of the game files
export const fillUnusedEntries = (bytes, filler) => {
  for (let index = 0; index < 2048; index += 1) {
    if (bytes[stepAt(index) + 7] === 0) {
      bytes[stepAt(index) + 5] = filler;
    }
  }

  return bytes;
};

export { linkTo };
