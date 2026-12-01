import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { createLogger } from "../logging/logger.ts";
import { redactPath, requestLogger } from "./request-logger.ts";

function setup() {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (l) => lines.push(l) } });
  return { lines, middleware: requestLogger(logger) };
}

function run(middleware: ReturnType<typeof requestLogger>, url: string, status = 200) {
  const req = { method: "GET", originalUrl: url };
  const res = Object.assign(new EventEmitter(), { statusCode: status });
  let called = false;
  middleware(req, res, () => {
    called = true;
  });
  res.emit("finish");
  return called;
}

describe("requestLogger", () => {
  it("logs method, path, status and duration, never the query string", () => {
    const { lines, middleware } = setup();
    expect(run(middleware, "/api/auth/verify-email?token=SECRET123&callbackURL=/x", 302)).toBe(
      true,
    );
    expect(lines).toHaveLength(1);
    expect(lines.join("")).not.toContain("SECRET123");
    const entry = JSON.parse(lines[0] ?? "{}");
    expect(entry).toMatchObject({
      method: "GET",
      path: "/api/auth/verify-email",
      status: 302,
    });
    expect(typeof entry.durationMs).toBe("number");
  });

  it("redacts the reset-password token carried in the path", () => {
    const { lines, middleware } = setup();
    run(middleware, "/api/auth/reset-password/SECRET123?callbackURL=/x");
    expect(lines.join("")).not.toContain("SECRET123");
    expect(JSON.parse(lines[0] ?? "{}").path).toBe("/api/auth/reset-password/:token");
  });

  it("leaves ordinary paths untouched", () => {
    expect(redactPath("/ingresar")).toBe("/ingresar");
  });
});
