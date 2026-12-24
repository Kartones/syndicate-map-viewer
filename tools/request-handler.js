import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

import { DATA_FOLDER } from "../constants.js";
import {
  getContentType,
  groupDataFiles,
  resolveRequestPath,
} from "./static-paths.js";

const API_FILES_PATH = "/api/files";
const ALLOWED_METHODS = ["GET", "HEAD"];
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
  const fileNames = await readdir(join(rootFolder, DATA_FOLDER));

  send(request, response, STATUS_OK, JSON_CONTENT_TYPE, JSON.stringify(groupDataFiles(fileNames)));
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

const handleRequest = async (request, response, rootFolder) => {
  if (!ALLOWED_METHODS.includes(request.method)) {
    return sendStatus(request, response, STATUS_METHOD_NOT_ALLOWED, "Method not allowed");
  }

  const [urlPath] = request.url.split("?", 1);

  if (urlPath === API_FILES_PATH) {
    return sendFileList(request, response, rootFolder);
  }

  const relativePath = resolveRequestPath(urlPath);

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
