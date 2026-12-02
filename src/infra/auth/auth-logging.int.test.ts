import { inspect } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMemoryMailer } from "../../../tests/fakes/memory-mailer.ts";
import { authRequests } from "../../../tests/integration/auth-requests.ts";
import { resetDb, testDb } from "../../../tests/integration/db.ts";
import { testEnv } from "../../../tests/integration/env.ts";
import { stubTurnstile } from "../../../tests/integration/turnstile-stub.ts";
import { createTestUser, TEST_USER_PASSWORD } from "../../../tests/integration/users.ts";
import { createDb } from "../db/client.ts";
import { createLogger } from "../logging/logger.ts";
import { createAuth } from "./auth.ts";

const env = testEnv();
let restoreFetch: () => void;

beforeEach(async () => {
  await resetDb();
  restoreFetch = stubTurnstile();
});
afterEach(() => {
  restoreFetch();
  vi.restoreAllMocks();
});

// Regression test for a real leak: with the database down, Better Auth's default console
// logger printed Drizzle's error, whose message lists the query params (the session token).
it("never writes the session token to any log when the session lookup fails", async () => {
  const quiet = createLogger({ level: "error", destination: { write: () => {} } });
  const auth = createAuth({ db: testDb(), env, mailer: createMemoryMailer(), logger: quiet });
  const user = await createTestUser({ emailVerified: true, withPassword: true });
  const res = await authRequests(auth, env).signIn({
    email: user.email,
    password: TEST_USER_PASSWORD,
  });
  const cookie = res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  // The cookie value is "<token>.<signature>", URL-encoded; the token is what must not leak.
  const token = decodeURIComponent(cookie.split("=")[1] ?? "").split(".")[0] ?? "";
  expect(token.length).toBeGreaterThan(10);

  // Capture both our pino output and anything printed straight to the console.
  const lines: string[] = [];
  const logger = createLogger({ level: "debug", destination: { write: (l) => lines.push(l) } });
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => inspect(arg, { depth: 5 })).join(" "));
    });
  }
  // Port 1 refuses connections at once, so every query fails like a database outage.
  const { db: brokenDb, pool } = createDb("postgres://danance:danance@127.0.0.1:1/danance");
  const brokenAuth = createAuth({ db: brokenDb, env, mailer: createMemoryMailer(), logger });
  try {
    await brokenAuth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null);
  } finally {
    await pool.end();
  }

  expect(lines.length).toBeGreaterThan(0);
  expect(lines.join("\n")).not.toContain(token);
});

// Regression test for the HTTP path: errors thrown inside an /api/auth endpoint used to reach
// better-call's router, which printed them with console.error (query params included: a live
// password-reset token, the email someone typed) before answering 500.
it("never writes reset tokens or emails to any output when an auth endpoint's query fails", async () => {
  const resetToken = "RESETTOKENSENTINELq9w8e7r6";
  const email = "leak-sentinel@example.com";

  const lines: string[] = [];
  const logger = createLogger({ level: "debug", destination: { write: (l) => lines.push(l) } });
  const { db: brokenDb, pool } = createDb("postgres://danance:danance@127.0.0.1:1/danance");
  const brokenAuth = createAuth({ db: brokenDb, env, mailer: createMemoryMailer(), logger });
  const requests = authRequests(brokenAuth, env);

  // Capture every way text can leave the process: console.* and the raw stdout/stderr
  // streams (a library could write to them directly, bypassing console).
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => inspect(arg, { depth: 5 })).join(" "));
    });
  }
  const capture = (chunk: unknown): boolean => {
    lines.push(String(chunk));
    return true;
  };
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(capture);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(capture);

  const statuses: number[] = [];
  try {
    const base = `${env.BETTER_AUTH_URL}/api/auth`;
    statuses.push((await requests.resetPassword(resetToken, "clave-nueva-segura-123")).status);
    statuses.push(
      (await requests.get(`${base}/reset-password/${resetToken}?callbackURL=/`)).status,
    );
    statuses.push((await requests.signIn({ email })).status);
    statuses.push((await requests.signUp({ email })).status);
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
    await pool.end();
  }

  const output = lines.join("\n");
  expect(output).not.toContain(resetToken);
  expect(output).not.toContain(email);
  expect(statuses.every((status) => status >= 500)).toBe(true);
  // Not swallowed: each failure is logged exactly once through pino, with a redacted path.
  const failures = lines
    .filter((line) => line.includes('"msg":"auth request failed"'))
    .map((line) => (JSON.parse(line) as { path: string }).path);
  expect(failures).toEqual([
    "/api/auth/reset-password",
    "/api/auth/reset-password/:token",
    "/api/auth/sign-in/email",
    "/api/auth/sign-up/email",
  ]);
});

// `onAPIError.throw` must only change unexpected errors: an APIError (here a wrong password)
// still becomes Better Auth's normal 4xx response, not our generic 500.
it("keeps Better Auth's 4xx responses unchanged", async () => {
  const quiet = createLogger({ level: "error", destination: { write: () => {} } });
  const auth = createAuth({ db: testDb(), env, mailer: createMemoryMailer(), logger: quiet });
  const res = await authRequests(auth, env).signIn({ email: "nobody@example.com" });
  expect(res.status).toBe(401);
  expect(await res.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
});
