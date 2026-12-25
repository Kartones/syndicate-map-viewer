import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { isOwnHost } from "./own-host.js";

const createRequest = (host, localPort) => ({ headers: { host }, socket: { localPort } });

describe("isOwnHost", () => {
  it("accepts the local names with the port of the server only", () => {
    const hosts = ["127.0.0.1:8080", "localhost:8080", "127.0.0.1", "localhost:8081", "evil.example:8080", undefined];

    assert.deepEqual(hosts.map((host) => isOwnHost(createRequest(host, 8080))), [true, true, false, false, false, false]);
  });

  it("accepts a local name with no port on port 80, because a browser leaves out the default port", () => {
    const hosts = ["127.0.0.1", "localhost", "localhost:80", "evil.example"];

    assert.deepEqual(hosts.map((host) => isOwnHost(createRequest(host, 80))), [true, true, true, false]);
  });
});
