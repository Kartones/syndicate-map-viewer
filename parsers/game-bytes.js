import { assert } from "../utils/assert.js";
import { GAME_FILE_BYTES } from "./game-layout.js";

/*
  Each reader and each validator of a level file starts with this check: the arrays have fixed offsets, so the bytes
  of a shorter or a longer file are not a level
*/
export const assertGameBytes = (bytes) =>
  assert(bytes.length === GAME_FILE_BYTES, `Expected a GAME file of ${GAME_FILE_BYTES} bytes, got ${bytes.length}`);
