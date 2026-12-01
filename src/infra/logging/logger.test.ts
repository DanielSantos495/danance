import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger.ts";

it("redacts secrets, cookies and authorization headers", () => {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (l) => lines.push(l) } });
  logger.info(
    {
      apiKey: "sk-ant-123",
      token: "pk_abc",
      password: "hunter2hunter2",
      nested: { secret: "s3cr3t" },
      headers: { cookie: "session=1", authorization: "Bearer x" },
    },
    "hello",
  );
  const out = lines.join("");
  expect(out).toContain("hello");
  for (const value of [
    "sk-ant-123",
    "pk_abc",
    "hunter2hunter2",
    "s3cr3t",
    "session=1",
    "Bearer x",
  ]) {
    expect(out).not.toContain(value);
  }
});

// A value that must never reach a log line: it stands in for a session token that Drizzle
// would otherwise print as a query parameter.
const SENTINEL = "SESSIONTOKENSENTINEL";

function queryError(): DrizzleQueryError {
  const cause = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
    code: "ECONNREFUSED",
  });
  return new DrizzleQueryError('select "id" from "session" where "token" = $1', [SENTINEL], cause);
}

function captureLogger() {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (l) => lines.push(l) } });
  return { logger, output: () => lines.join("") };
}

describe("err serializer", () => {
  it("keeps the query and the cause but drops the params of a failed query", () => {
    const { logger, output } = captureLogger();
    logger.error({ err: queryError() }, "query failed");
    const out = output();
    expect(out).not.toContain(SENTINEL);
    expect(out).toContain('where \\"token\\" = $1');
    expect(out).toContain("ECONNREFUSED");
    const line = JSON.parse(out) as { err: Record<string, unknown> & { stack: string } };
    expect(line.err.params).toBeUndefined();
    expect(line.err.stack).toContain('where "token" = $1');
    expect(line.err.cause).toEqual({
      code: "ECONNREFUSED",
      message: "connect ECONNREFUSED 127.0.0.1:5432",
    });
  });

  it("drops the params of a failed query wrapped as another error's cause", () => {
    const { logger, output } = captureLogger();
    logger.error({ err: new Error("session lookup failed", { cause: queryError() }) }, "boom");
    const out = output();
    expect(out).not.toContain(SENTINEL);
    expect(out).toContain("session lookup failed");
  });

  // Better Auth's APIError copies the query error's text into its own message and into an
  // extra `body` field, so params can hide in any string, not only in message and stack.
  it("drops params copied into other fields of a wrapping error", () => {
    const { logger, output } = captureLogger();
    const inner = queryError();
    const wrapper = Object.assign(new Error(`Failed to get session: ${inner.message}`), {
      body: { message: inner.message, stack: inner.stack, nested: [{ params: [SENTINEL] }] },
      cause: inner,
    });
    logger.error({ err: wrapper }, "boom");
    const out = output();
    expect(out).not.toContain(SENTINEL);
    expect(out).toContain("Failed to get session: Failed query");
  });

  it("leaves ordinary errors untouched", () => {
    const { logger, output } = captureLogger();
    logger.error({ err: new Error("plain failure") }, "boom");
    const line = JSON.parse(output()) as { err: { message: string; stack: string } };
    expect(line.err.message).toBe("plain failure");
    expect(line.err.stack).toContain("plain failure");
  });
});
