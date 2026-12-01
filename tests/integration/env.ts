import { type Env, parseEnv } from "../../src/infra/config/env.ts";

/** Integration database; created by docker/postgres/init.sql. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://danance:danance@localhost:5432/danance_test";

/** A valid `Env` for tests, so no test depends on the developer's real `.env`. */
export function testEnv(overrides: Record<string, string> = {}): Env {
  return parseEnv({
    APP_ENV: "test",
    DATABASE_URL: TEST_DATABASE_URL,
    BETTER_AUTH_URL: "http://localhost:5173",
    BETTER_AUTH_SECRET: "test-secret-".padEnd(40, "x"),
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    MAIL_TRANSPORT: "outbox",
    MAIL_FROM: "danance <no-reply@example.com>",
    TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    LOG_LEVEL: "error",
    ...overrides,
  });
}
