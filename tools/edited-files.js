import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { EDITED_OUTPUT_FOLDER } from "../constants.js";
import { isEditedGameFileName, resolveEditedFileName } from "./static-paths.js";

export const EDITED_API_PREFIX = "/api/edited/";

const SAVE_CONTENT_TYPE = "application/octet-stream";
const LOCAL_HOST_NAMES = ["127.0.0.1", "localhost"];
const ORIGIN_SCHEME = "http://";

// The larger of the two file formats: the largest map of the game sizes, with no shared stack: header + 128 x 96 offsets of 4 bytes + 128 x 96 stacks of 12 levels
const MAX_SAVE_BYTES = 12 + 128 * 96 * 4 + 128 * 96 * 12;
// A level file is a memory image with a fixed size
const GAME_FILE_BYTES = 116010;
const MAX_DISCARDED_BYTES = 8 * 1024 * 1024;
const NO_BYTES = 0;

const STATUS_OK = 200;
const STATUS_BAD_REQUEST = 400;
const STATUS_FORBIDDEN = 403;
const STATUS_NOT_FOUND = 404;
const STATUS_TOO_LARGE = 413;
const STATUS_UNSUPPORTED_TYPE = 415;

const reject = (status, message) => ({ status, message });

/*
  A page of another site can send a request to this server from the browser of the user. The browser then sends the
  Origin of that page. With DNS rebinding the page uses its own host name for 127.0.0.1, and the Host header shows it.
*/
const isOwnHost = (request) =>
  LOCAL_HOST_NAMES.some((name) => request.headers.host === `${name}:${request.socket.localPort}`);

const isOwnOrigin = (request) =>
  request.headers.origin === undefined || request.headers.origin === `${ORIGIN_SCHEME}${request.headers.host}`;

/*
  Returns the reason to refuse a save as { status, message }, or null when the request can write the file `name`
*/
const checkSaveRequest = (request, name) => {
  if (!isOwnHost(request) || !isOwnOrigin(request)) {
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
  Reads the request to its end and returns the body, or null when it is larger than maxBytes. A client gets the answer
  only after the server read its whole body, so a larger body is read and dropped. Above MAX_DISCARDED_BYTES the
  connection is closed with no answer.
*/
export const readBody = async (request, maxBytes) => {
  const chunks = [];
  let size = 0;

  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;

    if (size > MAX_DISCARDED_BYTES) {
      request.destroy();

      return null;
    }

    if (size <= maxBytes) {
      chunks.push(chunk);
    }
  }

  return size > maxBytes ? null : Buffer.concat(chunks);
};

/*
  A reader never sees a file that is written in part: the bytes go to a temporary file of the same folder,
  and a rename puts it in place in one step
*/
const writeAtomically = async (folder, name, bytes) => {
  const temporaryPath = join(folder, `.${name}.${randomUUID()}.tmp`);

  await mkdir(folder, { recursive: true });

  try {
    await writeFile(temporaryPath, bytes);
    await rename(temporaryPath, join(folder, name));
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
};

/*
  Handles PUT /api/edited/<name>: writes the body to output/edited/<name>. Returns { status, message } to send.
*/
export const saveEditedFile = async (request, urlPath, rootFolder) => {
  const name = resolveEditedFileName(urlPath, EDITED_API_PREFIX);
  const rejection = checkSaveRequest(request, name);
  const body = await readBody(request, rejection === null ? MAX_SAVE_BYTES : NO_BYTES);

  if (rejection !== null) {
    return rejection;
  }

  if (body === null) {
    return reject(STATUS_TOO_LARGE, "Body too large");
  }

  if (isEditedGameFileName(name) && body.length !== GAME_FILE_BYTES) {
    return reject(STATUS_BAD_REQUEST, `Expected a level file of ${GAME_FILE_BYTES} bytes`);
  }

  await writeAtomically(join(rootFolder, EDITED_OUTPUT_FOLDER), name, body);

  return { status: STATUS_OK, message: "Saved" };
};

export const listEditedFiles = (rootFolder) => readdir(join(rootFolder, EDITED_OUTPUT_FOLDER)).catch(() => []);
