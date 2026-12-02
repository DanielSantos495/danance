import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.ts";

const valid = {
  APP_ENV: "development",
  DATABASE_URL: "postgres://danance:danance@localhost:5432/danance",
  BETTER_AUTH_URL: "http://localhost:5173",
  BETTER_AUTH_SECRET: "x".repeat(32),
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  MAIL_TRANSPORT: "outbox",
  MAIL_FROM: "danance <no-reply@example.com>",
  TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};

// Runs `fn` and returns the error it throws; fails loudly if nothing is thrown.
function captureError(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the function to throw");
}

describe("parseEnv", () => {
  it("decodes the encryption key and applies defaults", () => {
    const env = parseEnv(valid);
    expect(env.DATA_ENCRYPTION_KEY).toHaveLength(32);
    expect(env.OUTBOX_DIR).toBe(".tmp/outbox");
    expect(env.LOG_LEVEL).toBe("info");
  });

  it("rejects a 31-byte key without echoing it", () => {
    const key = Buffer.alloc(31, 1).toString("base64");
    const error = captureError(() => parseEnv({ ...valid, DATA_ENCRYPTION_KEY: key }));
    expect(error.message).toContain("DATA_ENCRYPTION_KEY");
    expect(error.message).not.toContain(key);
  });

  it("requires resend, https and real Turnstile keys in production", () => {
    const error = captureError(() => parseEnv({ ...valid, APP_ENV: "production" }));
    for (const key of ["MAIL_TRANSPORT", "BETTER_AUTH_URL", "TURNSTILE_SECRET_KEY"]) {
      expect(error.message).toContain(key);
    }
  });

  it("requires RESEND_API_KEY when mail goes through Resend", () => {
    expect(() => parseEnv({ ...valid, MAIL_TRANSPORT: "resend" })).toThrow(/RESEND_API_KEY/);
  });

  it("rejects a short auth secret without echoing it", () => {
    const secret = "short-secret";
    const error = captureError(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: secret }));
    expect(error.message).toContain("BETTER_AUTH_SECRET");
    expect(error.message).not.toContain(secret);
  });

  // A production config that passes every other rule, so only the key under test fails.
  const production = {
    ...valid,
    APP_ENV: "production",
    BETTER_AUTH_URL: "https://danance.example.com",
    MAIL_TRANSPORT: "resend",
    RESEND_API_KEY: "re_live_value",
    TURNSTILE_SECRET_KEY: "0x4AAAAAAA-real-secret",
  };

  it("accepts a production config with its own secrets", () => {
    expect(parseEnv(production).APP_ENV).toBe("production");
  });

  it.each([
    ["BETTER_AUTH_SECRET", "replace-with-openssl-rand-base64-32"],
    ["BETTER_AUTH_SECRET", "e2e-only-secret-not-used-anywhere-else-000000"],
    ["DATA_ENCRYPTION_KEY", "4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uI="],
  ])("rejects the published %s value in production without echoing it", (key, value) => {
    const error = captureError(() => parseEnv({ ...production, [key]: value }));
    expect(error.message).toContain(key);
    expect(error.message).not.toContain(value);
  });

  it("allows the e2e values outside production", () => {
    const e2e = {
      ...valid,
      APP_ENV: "e2e",
      BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-000000",
      DATA_ENCRYPTION_KEY: "4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uI=",
    };
    expect(parseEnv(e2e).APP_ENV).toBe("e2e");
  });
});
