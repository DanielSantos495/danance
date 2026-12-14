import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { trustPlatformProxy } from "./proxy-trust.ts";

// A real Express app on a random port (listen(0)), hit with real HTTP: the test checks what
// Express actually computes, not what a mock says it would.
async function protocolSeenByApp(headers: Record<string, string>): Promise<string> {
  const app = express();
  trustPlatformProxy(app);
  app.get("/", (req, res) => {
    res.send(req.protocol);
  });
  server = app.listen(0);
  await new Promise((resolve) => server?.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/`, { headers });
  return response.text();
}

let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

afterEach(() => {
  server?.close();
  server = undefined;
});

describe("trustPlatformProxy", () => {
  it("reports https when the platform proxy forwarded an https request", async () => {
    // Railway receives https and forwards plain http to the container, adding this header.
    expect(await protocolSeenByApp({ "x-forwarded-proto": "https" })).toBe("https");
  });

  it("reports http when no proxy header is present", async () => {
    expect(await protocolSeenByApp({})).toBe("http");
  });
});
