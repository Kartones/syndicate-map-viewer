import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { EDITED_OUTPUT_FOLDER } from "../constants.js";
import { GAME_FILE_BYTES } from "../parsers/game-layout.js";
import { STATUS_BAD_REQUEST, STATUS_FORBIDDEN, STATUS_NOT_FOUND, STATUS_OK, STATUS_TOO_LARGE, STATUS_UNSUPPORTED_TYPE } from "./http-status.js";
import { listFileNames } from "./list-files.js";
import { MAX_MAP_BYTES, isMapBody } from "./map-body.js";
import { NO_BYTES, readBody } from "./read-body.js";
import { ensureFolderInsideRoot } from "./root-folder.js";
import { isEditedGameFileName, resolveEditedFileName } from "./static-paths.js";

export const EDITED_API_PREFIX = "/api/edited/";

const SAVE_CONTENT_TYPE = "application/octet-stream";
const ORIGIN_SCHEME = "http://";
const MAX_SAVE_BYTES = Math.max(MAX_MAP_BYTES, GAME_FILE_BYTES);

const reject = (status, message) => ({ status, message });

/*
  A page of another site can send a request to this server from the browser of the user. The browser then sends the
  Origin of that page.
*/
const isOwnOrigin = (request) =>
  request.headers.origin === undefined || request.headers.origin === `${ORIGIN_SCHEME}${request.headers.host}`;

/*
  Returns the reason to refuse a save as { status, message }, or null when the request can write the file `name`
*/
const checkSaveRequest = (request, name) => {
  if (!isOwnOrigin(request)) {
    return reject(STATUS_FORBIDDEN, "Forbidden");
  }

  if (name === null) {
    return reject(STATUS_NOT_FOUND, "Not found");
  }

  if (request.headers["content-type"] !== SAVE_CONTENT_TYPE) {
    return reject(STATUS_UNSUPPORTED_TYPE, `Expected Content-Type ${SAVE_CONTENT_TYPE}`);
  }

  return null;
};

/*
  Returns the reason to refuse the body as { status, message }, or null when it is a file of the format that `name` needs
*/
const checkSaveBody = (name, body) => {
  if (body === null) {
    return reject(STATUS_TOO_LARGE, "Body too large");
  }

  if (isEditedGameFileName(name)) {
    return body.length === GAME_FILE_BYTES ? null : reject(STATUS_BAD_REQUEST, `Expected a level file of ${GAME_FILE_BYTES} bytes`);
  }

  return isMapBody(body) ? null : reject(STATUS_BAD_REQUEST, "Expected a map file");
};

/*
  A reader never sees a file that is written in part: the bytes go to a temporary file of the same folder,
  and a rename puts it in place in one step
*/
const writeAtomically = async (folder, name, bytes) => {
  const temporaryPath = join(folder, `.${name}.${randomUUID()}.tmp`);

  try {
    await writeFile(temporaryPath, bytes);
    await rename(temporaryPath, join(folder, name));
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
};

const writeEditedFile = async (rootFolder, name, body) => {
  const folder = await ensureFolderInsideRoot(rootFolder, EDITED_OUTPUT_FOLDER);

  if (folder === null) {
    return reject(STATUS_FORBIDDEN, `The folder ${EDITED_OUTPUT_FOLDER} is outside the repository`);
  }

  await writeAtomically(folder, name, body);

  return { status: STATUS_OK, message: "Saved" };
};

/*
  Handles PUT /api/edited/<name>: writes the body to output/edited/<name>. Returns { status, message } to send.
*/
export const saveEditedFile = async (request, urlPath, rootFolder) => {
  const name = resolveEditedFileName(urlPath, EDITED_API_PREFIX);
  const requestRejection = checkSaveRequest(request, name);
  const body = await readBody(request, requestRejection === null ? MAX_SAVE_BYTES : NO_BYTES);
  const rejection = requestRejection ?? checkSaveBody(name, body);

  return rejection ?? writeEditedFile(rootFolder, name, body);
};

export const listEditedFiles = async (rootFolder) => {
  try {
    return await listFileNames(rootFolder, EDITED_OUTPUT_FOLDER);
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
};
