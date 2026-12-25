import {
  PEDESTRIAN_FLAGS_11_OFFSET,
  PEDESTRIAN_NEXT_STATUS_OFFSET,
  PEDESTRIAN_SCRIPT_CURRENT_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  PEDESTRIAN_STATUS_OFFSET,
} from "./game-layout.js";
import { readUint16 } from "./game-links.js";

/*
  The status of a pedestrian (see "The status of a pedestrian" in doc/level-file-research.md) and the bits of its
  byte 11 that decide the status.
*/
export const STATUS_STANDS = 0;
export const STATUS_RUNS_SCRIPT = 1;
export const STATUS_PASSENGER = 8;
export const STATUS_DEAD = 26;
export const STATUS_WALKS_AROUND = 29;

export const FLAG_DEAD = 1;
export const FLAG_WALKS_AROUND = 16;

/*
  The statuses of the 7821 pedestrians with no script in the 60 level files. Each other status is a step of a script
  or a passenger.
*/
export const STATUSES_WITHOUT_SCRIPT = Object.freeze([STATUS_STANDS, 14, 15, STATUS_DEAD, STATUS_WALKS_AROUND, 36, 41]);

const readStatus = (bytes, offset) => bytes[offset + PEDESTRIAN_STATUS_OFFSET];

const hasScript = (bytes, offset) =>
  [PEDESTRIAN_SCRIPT_START_OFFSET, PEDESTRIAN_SCRIPT_CURRENT_OFFSET].some((field) => readUint16(bytes, offset + field) !== 0);

/*
  True for a pedestrian at the file offset with no script and a status that no such pedestrian of the game files has
*/
export const lacksScript = (bytes, offset) => !hasScript(bytes, offset) && !STATUSES_WITHOUT_SCRIPT.includes(readStatus(bytes, offset));

/*
  True when a copy of the pedestrian that has no script cannot keep the status. A dead body stays dead.
*/
export const isStatusOfScript = (bytes, offset) =>
  readStatus(bytes, offset) !== STATUS_DEAD && (hasScript(bytes, offset) || lacksScript(bytes, offset));

// The rule of the code of the game for a pedestrian with no action
const defaultStatus = (bytes, offset) => {
  if ((bytes[offset + PEDESTRIAN_FLAGS_11_OFFSET] & FLAG_WALKS_AROUND) !== 0) {
    return STATUS_WALKS_AROUND;
  }

  return readUint16(bytes, offset + PEDESTRIAN_SCRIPT_START_OFFSET) === 0 ? STATUS_STANDS : STATUS_RUNS_SCRIPT;
};

/*
  Writes the default status of the code of the game to the status and to the next status: 29 with bit 16 of byte 11,
  else 1 with a script, else 0. bytes is a copy that the caller owns, with byte 11 and the script fields in place.
*/
export const writeDefaultStatus = (bytes, offset) => {
  const status = defaultStatus(bytes, offset);

  bytes[offset + PEDESTRIAN_STATUS_OFFSET] = status;
  bytes[offset + PEDESTRIAN_NEXT_STATUS_OFFSET] = status;
};
