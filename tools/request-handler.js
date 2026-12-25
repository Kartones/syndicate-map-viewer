import { join } from "node:path";

import { DATA_FOLDER, EDITED_OUTPUT_FOLDER } from "../constants.js";
import { EDITED_API_PREFIX, listEditedFiles, saveEditedFile } from "./edited-files.js";
import { STATUS_FORBIDDEN, STATUS_METHOD_NOT_ALLOWED, STATUS_NOT_FOUND, STATUS_OK, STATUS_SERVER_ERROR } from "./http-status.js";
import { listFileNames } from "./list-files.js";
import { isOwnHost } from "./own-host.js";
import { NO_BYTES, readBody } from "./read-body.js";
import { sendBody, sendStatus } from "./responses.js";
import { sendFile } from "./send-file.js";
import { groupDataFiles, resolveEditedFileName, resolveRequestPath } from "./static-paths.js";

const API_FILES_PATH = "/api/files";
const EDITED_PREFIX = "/edited/";
const READ_METHODS = ["GET", "HEAD"];
const SAVE_METHOD = "PUT";
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const DISCONNECT_ERROR_CODES = ["ERR_STREAM_PREMATURE_CLOSE", "ECONNRESET"];

const sendFileList = async (request, response, rootFolder) => {
  const [fileNames, editedFileNames] = await Promise.all([
    listFileNames(rootFolder, DATA_FOLDER),
    listEditedFiles(rootFolder),
  ]);

  sendBody(request, response, STATUS_OK, JSON_CONTENT_TYPE, JSON.stringify(groupDataFiles(fileNames, editedFileNames)));
};

const handleSave = async (request, response, urlPath, rootFolder) => {
  const { status, message } = await saveEditedFile(request, urlPath, rootFolder);

  return sendStatus(request, response, status, message);
};

const refuseHost = async (request, response) => {
  await readBody(request, NO_BYTES);

  return sendStatus(request, response, STATUS_FORBIDDEN, "Forbidden");
};

const refuseMethod = async (request, response, isSavePath) => {
  const allowedMethods = isSavePath ? [SAVE_METHOD] : READ_METHODS;

  await readBody(request, NO_BYTES);

  return sendStatus(request, response, STATUS_METHOD_NOT_ALLOWED, "Method not allowed", { Allow: allowedMethods.join(", ") });
};

const resolveReadPath = (urlPath) => {
  if (!urlPath.startsWith(EDITED_PREFIX)) {
    return resolveRequestPath(urlPath);
  }

  const name = resolveEditedFileName(urlPath, EDITED_PREFIX);

  return name === null ? null : join(EDITED_OUTPUT_FOLDER, name);
};

const handleRead = (request, response, urlPath, rootFolder) => {
  if (urlPath === API_FILES_PATH) {
    return sendFileList(request, response, rootFolder);
  }

  const relativePath = resolveReadPath(urlPath);

  if (relativePath === null) {
    return sendStatus(request, response, STATUS_NOT_FOUND, "Not found");
  }

  return sendFile(request, response, rootFolder, relativePath);
};

const handleRequest = async (request, response, rootFolder) => {
  const [urlPath] = request.url.split("?", 1);
  const isSavePath = urlPath.startsWith(EDITED_API_PREFIX);

  if (!isOwnHost(request)) {
    return refuseHost(request, response);
  }

  if (request.method === SAVE_METHOD && isSavePath) {
    return handleSave(request, response, urlPath, rootFolder);
  }

  if (!READ_METHODS.includes(request.method)) {
    return refuseMethod(request, response, isSavePath);
  }

  return handleRead(request, response, urlPath, rootFolder);
};

const isClientDisconnect = (request, error) => request.destroyed && DISCONNECT_ERROR_CODES.includes(error.code);

const handleError = (request, response, error) => {
  if (isClientDisconnect(request, error)) {
    return response.destroy();
  }

  console.error(`${request.method} ${request.url}:`, error);

  if (response.headersSent) {
    return response.destroy();
  }

  sendStatus(request, response, STATUS_SERVER_ERROR, "Internal server error");
};

/*
  Returns a node:http request listener that serves the viewer files below rootFolder
*/
export const createRequestHandler = (rootFolder) => (request, response) => {
  handleRequest(request, response, rootFolder).catch((error) => handleError(request, response, error));
};
