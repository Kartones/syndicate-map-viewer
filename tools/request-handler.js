import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

import { DATA_FOLDER, EDITED_OUTPUT_FOLDER } from "../constants.js";
import { EDITED_API_PREFIX, listEditedFiles, readBody, saveEditedFile } from "./edited-files.js";
import {
  getContentType,
  groupDataFiles,
  resolveEditedFileName,
  resolveRequestPath,
} from "./static-paths.js";

const API_FILES_PATH = "/api/files";
const EDITED_PREFIX = "/edited/";
const READ_METHODS = ["GET", "HEAD"];
const SAVE_METHOD = "PUT";
const NO_BYTES = 0;
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const STATUS_OK = 200;
const STATUS_NOT_FOUND = 404;
const STATUS_METHOD_NOT_ALLOWED = 405;
const STATUS_SERVER_ERROR = 500;

const send = (request, response, status, contentType, body) => {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(request.method === "HEAD" ? undefined : body);
};

const sendStatus = (request, response, status, message) =>
  send(request, response, status, TEXT_CONTENT_TYPE, message);

const sendFileList = async (request, response, rootFolder) => {
  const [fileNames, editedFileNames] = await Promise.all([
    readdir(join(rootFolder, DATA_FOLDER)),
    listEditedFiles(rootFolder),
  ]);

  send(request, response, STATUS_OK, JSON_CONTENT_TYPE, JSON.stringify(groupDataFiles(fileNames, editedFileNames)));
};

const statFile = async (filePath) => {
  const stats = await stat(filePath).catch(() => null);

  return stats?.isFile() ? stats : null;
};

const sendFile = async (request, response, rootFolder, relativePath) => {
  const filePath = join(rootFolder, relativePath);
  const stats = await statFile(filePath);

  if (stats === null) {
    return sendStatus(request, response, STATUS_NOT_FOUND, "Not found");
  }

  response.writeHead(STATUS_OK, {
    "Content-Type": getContentType(relativePath),
    "Content-Length": stats.size,
    "Cache-Control": "no-store",
  });

  if (request.method === "HEAD") {
    return response.end();
  }

  await pipeline(createReadStream(filePath), response);
};

const handleSave = async (request, response, urlPath, rootFolder) => {
  const { status, message } = await saveEditedFile(request, urlPath, rootFolder);

  return sendStatus(request, response, status, message);
};

const refuseMethod = async (request, response) => {
  await readBody(request, NO_BYTES);

  return sendStatus(request, response, STATUS_METHOD_NOT_ALLOWED, "Method not allowed");
};

const resolveReadPath = (urlPath) => {
  if (!urlPath.startsWith(EDITED_PREFIX)) {
    return resolveRequestPath(urlPath);
  }

  const name = resolveEditedFileName(urlPath, EDITED_PREFIX);

  return name === null ? null : join(EDITED_OUTPUT_FOLDER, name);
};

const handleRequest = async (request, response, rootFolder) => {
  const [urlPath] = request.url.split("?", 1);

  if (request.method === SAVE_METHOD && urlPath.startsWith(EDITED_API_PREFIX)) {
    return handleSave(request, response, urlPath, rootFolder);
  }

  if (!READ_METHODS.includes(request.method)) {
    return refuseMethod(request, response);
  }

  if (urlPath === API_FILES_PATH) {
    return sendFileList(request, response, rootFolder);
  }

  const relativePath = resolveReadPath(urlPath);

  if (relativePath === null) {
    return sendStatus(request, response, STATUS_NOT_FOUND, "Not found");
  }

  return sendFile(request, response, rootFolder, relativePath);
};

const handleError = (request, response, error) => {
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
