import { DrizzleQueryError } from "drizzle-orm";
import { expect, it } from "vitest";
import { createLogger } from "../logging/logger.ts";
import { betterAuthLogger } from "./better-auth-logger.ts";

const SENTINEL = "SESSIONTOKENSENTINEL";

function capture() {
  const lines: string[] = [];
  const logger = createLogger({ level: "debug", destination: { write: (l) => lines.push(l) } });
  return { adapter: betterAuthLogger(logger), lines };
}

function queryError(): DrizzleQueryError {
  return new DrizzleQueryError('select * from "session" where "token" = $1', [SENTINEL], {
    message: "connect ECONNREFUSED",
  } as Error);
}

it("forwards Better Auth logs to pino at the same level, without query params", () => {
  const { adapter, lines } = capture();
  // The exact call Better Auth makes when a session lookup hits a broken database.
  adapter.log?.("error", "Better auth was unable to query your database.\nError: ", queryError());
  expect(lines).toHaveLength(1);
  const out = lines.join("");
  expect(out).not.toContain(SENTINEL);
  const line = JSON.parse(out) as { level: number; msg: string; err: { message: string } };
  expect(line.level).toBe(50); // pino's numeric code for "error"
  expect(line.msg).toContain("Better auth was unable to query your database.");
  expect(line.err.message).toContain("Failed query");
});

it("strips params from a message string and from extra arguments", () => {
  const { adapter, lines } = capture();
  adapter.log?.("warn", queryError().message, { body: { message: queryError().message } });
  const out = lines.join("");
  expect(out).not.toContain(SENTINEL);
  expect((JSON.parse(out) as { level: number }).level).toBe(40);
});
