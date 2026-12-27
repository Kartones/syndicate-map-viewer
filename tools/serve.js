import { createServer } from "node:http";
import { join } from "node:path";

import { parsePort } from "./parse-port.js";
import { createRequestHandler } from "./request-handler.js";

const ROOT_FOLDER = join(import.meta.dirname, "..");
const HOST = "127.0.0.1";
const EXIT_FAILURE = 1;

const exitWithError = (message) => {
  console.error(message);
  process.exit(EXIT_FAILURE);
};

const readPort = () => {
  try {
    return parsePort(process.env.PORT);
  } catch (error) {
    return exitWithError(error.message);
  }
};

const describeServerError = (error, port) =>
  error.code === "EADDRINUSE" ? `Port ${port} is in use. Set PORT to use another port.` : `Server error: ${error.message}`;

const port = readPort();
const server = createServer(createRequestHandler(ROOT_FOLDER));

server.on("error", (error) => exitWithError(describeServerError(error, port)));

server.listen(port, HOST, () => {
  console.log(`Viewer: http://${HOST}:${port}/`);
});
