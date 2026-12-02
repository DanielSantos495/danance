import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSessionWithHeaders } from "../../app/lib/session.server.ts";
import { type Auth, createAuth } from "../../src/infra/auth/auth.ts";
import { session } from "../../src/infra/db/schema/index.ts";
import { createLogger } from "../../src/infra/logging/logger.ts";
import { createMemoryMailer } from "../fakes/memory-mailer.ts";
import { authRequests } from "./auth-requests.ts";
import { resetDb, testDb } from "./db.ts";
import { testEnv } from "./env.ts";
import { stubTurnstile } from "./turnstile-stub.ts";
import { createTestUser, TEST_USER_PASSWORD } from "./users.ts";

// vi.hoisted + vi.mock: replace the composition root for this file only, so the helper under
// test talks to an auth instance wired to the test database instead of the real `.env`.
const state = vi.hoisted(() => ({ auth: undefined as Auth | undefined }));
vi.mock("@/composition/container", () => ({ getContainer: () => ({ auth: state.auth }) }));

const env = testEnv();

// Turns `Set-Cookie: name=value; Path=/; HttpOnly` lines into a `Cookie: name=value` header,
// what a browser would send back on the next request.
function cookieHeader(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

describe("getSessionWithHeaders", () => {
  let restoreFetch: () => void;

  beforeEach(async () => {
    await resetDb();
    restoreFetch = stubTurnstile();
    state.auth = createAuth({
      db: testDb(),
      env,
      mailer: createMemoryMailer(),
      logger: createLogger({ level: "error" }),
    });
  });

  afterEach(() => restoreFetch());

  async function signedInCookie(): Promise<{ userId: string; cookie: string }> {
    const user = await createTestUser({ emailVerified: true, withPassword: true });
    const { signIn } = authRequests(state.auth as Auth, env);
    const res = await signIn({ email: user.email, password: TEST_USER_PASSWORD });
    expect(res.ok).toBe(true);
    return { userId: user.id, cookie: cookieHeader(res) };
  }

  function requestWith(cookie: string): Request {
    return new Request(`${env.BETTER_AUTH_URL}/`, { headers: { cookie } });
  }

  it("returns the user for a valid session cookie", async () => {
    const { userId, cookie } = await signedInCookie();
    const { user, setCookie } = await getSessionWithHeaders(requestWith(cookie));
    expect(user?.id).toBe(userId);
    // A fresh session needs no refresh, so nothing to forward.
    expect(setCookie).toEqual([]);
  });

  it("returns null without a cookie", async () => {
    expect((await getSessionWithHeaders(requestWith(""))).user).toBeNull();
  });

  it("returns the refreshed cookie once the session is older than updateAge", async () => {
    const { userId, cookie } = await signedInCookie();
    // Age the session: expiring in 1 day means it was issued ~6 days ago (7-day lifetime),
    // past the 1-day updateAge, so Better Auth extends it and re-sends the cookie.
    await testDb()
      .update(session)
      .set({ expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
      .where(eq(session.userId, userId));
    const { user, setCookie } = await getSessionWithHeaders(requestWith(cookie));
    expect(user?.id).toBe(userId);
    expect(setCookie.join("\n")).toMatch(/session_token=/);
  });
});
