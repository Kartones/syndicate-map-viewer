import { join } from "node:path";
import { readFileSync } from "node:fs";

import { DATA_FOLDER } from "../constants.js";

export const readDataFile = (filename) => {
  const fileContentsBuffer = readFileSync(join(DATA_FOLDER, filename), null);

  return new Uint8Array(
    fileContentsBuffer.buffer,
    fileContentsBuffer.byteOffset,
    fileContentsBuffer.length
  );
};
