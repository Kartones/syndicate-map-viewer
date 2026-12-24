import { createServer } from "node:http";
import { join } from "node:path";

import { createRequestHandler } from "./request-handler.js";

const ROOT_FOLDER = join(import.meta.dirname, "..");
const HOST = "127.0.0.1";
const DEFAULT_PORT = 8080;
const PORT = Number(process.env.PORT) || DEFAULT_PORT;

const server = createServer(createRequestHandler(ROOT_FOLDER));

server.listen(PORT, HOST, () => {
  console.log(`Viewer: http://${HOST}:${PORT}/`);
});
