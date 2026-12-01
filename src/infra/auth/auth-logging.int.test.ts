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
