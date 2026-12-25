import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";

const SERVE_PATH = join(import.meta.dirname, "serve.js");
const HOST = "127.0.0.1";
const TIMEOUT_MS = 5000;

const runServer = async (port) => {
  const child = spawn(process.execPath, [SERVE_PATH], { env: { ...process.env, PORT: port }, timeout: TIMEOUT_MS });
  const [stdout, stderr, [exitCode]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, "close")]);

  return { stdout, stderr, exitCode };
};

describe("serve", () => {
  it("prints one line and exits with an error for a bad port", async () => {
    assert.deepEqual(await runServer("99999"), {
      stdout: "",
      stderr: 'PORT must be an integer from 1 to 65535, got "99999"\n',
      exitCode: 1,
    });
  });

  it("prints one line and exits with an error when the port is in use", async () => {
    const blocker = createServer();

    await new Promise((resolve) => blocker.listen(0, HOST, resolve));

    const { port } = blocker.address();
    const result = await runServer(String(port));

    await new Promise((resolve) => blocker.close(resolve));

    assert.deepEqual(result, {
      stdout: "",
      stderr: `Port ${port} is in use. Set PORT to use another port.\n`,
      exitCode: 1,
    });
  });
});
