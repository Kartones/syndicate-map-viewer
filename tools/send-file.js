import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

import { STATUS_NOT_FOUND, STATUS_OK } from "./http-status.js";
import { isHeadRequest, sendStatus, writeHeaders } from "./responses.js";
import { resolveInsideRoot } from "./root-folder.js";
import { getContentType } from "./static-paths.js";

const NO_FILE_ERROR_CODES = ["ENOENT", "ENOTDIR", "EISDIR"];

const openFile = async (rootFolder, relativePath) => {
  try {
    const filePath = await resolveInsideRoot(rootFolder, relativePath);

    return filePath === null ? null : await open(filePath);
  } catch (error) {
    if (NO_FILE_ERROR_CODES.includes(error.code)) {
      return null;
    }

    throw error;
  }
};

/*
  Opens the file one time, so the length and the bytes are of the same file when a save replaces it in between
*/
export const sendFile = async (request, response, rootFolder, relativePath) => {
  await using handle = await openFile(rootFolder, relativePath);
  const stats = await handle?.stat();

  if (!stats?.isFile()) {
    return sendStatus(request, response, STATUS_NOT_FOUND, "Not found");
  }

  writeHeaders(response, STATUS_OK, getContentType(relativePath), stats.size);

  if (isHeadRequest(request)) {
    return response.end();
  }

  await pipeline(handle.createReadStream(), response);
};
