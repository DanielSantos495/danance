import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryMailer } from "../../../tests/fakes/memory-mailer.ts";
import { authRequests } from "../../../tests/integration/auth-requests.ts";
import { resetDb, testDb } from "../../../tests/integration/db.ts";
import { testEnv } from "../../../tests/integration/env.ts";
import { stubTurnstile } from "../../../tests/integration/turnstile-stub.ts";
import {
  countSessions,
  countUsers,
  createTestUser,
  findUser,
  findUserByEmail,
  providerIdsOf,
  TEST_USER_PASSWORD,
} from "../../../tests/integration/users.ts";
import type { MailMessage } from "../../ports/mailer.ts";
import type { Db } from "../db/client.ts";
import { createLogger } from "../logging/logger.ts";
import { AUTH_RATE_LIMITS, type Auth, createAuth } from "./auth.ts";

type Requests = ReturnType<typeof authRequests>;

// Version nibble "7" and variant bits "8-b": the shape newId() produces.
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// The emails are plain text with the link on its own "Label: <url>" line.
function linkFrom(mail: MailMessage): string {
  const match = mail.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error(`no link in email "${mail.subject}"`);
  return match[0];
}

// Reset links look like <base>/reset-password/<token>?callbackURL=...
function tokenFrom(mail: MailMessage): string {
  const token = new URL(linkFrom(mail)).pathname.split("/").pop();
  if (!token) throw new Error("no token in reset link");
  return token;
}

describe("Better Auth server", () => {
  let mailer: ReturnType<typeof createMemoryMailer>;
  let auth: Auth;
  let restoreFetch: () => void;
  // Rebuilt per test (they close over that test's `auth`), so declared here and assigned below.
  let signUp: Requests["signUp"];
  let signIn: Requests["signIn"];
  let requestReset: Requests["requestReset"];
  let resetPassword: Requests["resetPassword"];
  let get: Requests["get"];

  beforeEach(async () => {
    await resetDb();
    restoreFetch = stubTurnstile();
    mailer = createMemoryMailer();
    const env = testEnv();
    auth = createAuth({ db: testDb(), env, mailer, logger: createLogger({ level: "error" }) });
    ({ signUp, signIn, requestReset, resetPassword, get } = authRequests(auth, env));
  });

  afterEach(() => restoreFetch());

  function firstMail(): MailMessage {
    const mail = mailer.sent[0];
    if (!mail) throw new Error("no email sent");
    return mail;
  }

  function lastMailTo(to: string): MailMessage {
    const mail = mailer.sent.filter((m) => m.to === to).at(-1);
    if (!mail) throw new Error(`no email sent to ${to}`);
    return mail;
  }

  async function signUpVerifyAndSignIn(): Promise<{ userId: string }> {
    expect((await signUp()).ok).toBe(true);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    await get(linkFrom(firstMail()));
    expect((await signIn()).ok).toBe(true);
    const user = await findUserByEmail("ana@example.com");
    if (!user) throw new Error("user was not created");
    return { userId: user.id };
  }

  it("rejects sign-up without a captcha token", async () => {
    const res = await signUp({ captcha: null });
    expect(res.status).toBe(400);
    expect(await countUsers()).toBe(0);
  });

  it("signs up unverified with a UUIDv7 id and emails a verification link", async () => {
    expect((await signUp()).ok).toBe(true);
    const user = await findUserByEmail("ana@example.com");
    expect(user?.emailVerified).toBe(false);
    expect(user?.id).toMatch(UUID_V7);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]).toMatchObject({
      to: "ana@example.com",
      subject: "Confirma tu correo en danance",
    });
    expect(firstMail().text).toContain("/api/auth/verify-email?token=");
  });

  it("refuses to sign in before verification and sends a fresh link", async () => {
    await signUp();
    const res = await signIn();
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
  });

  it("verifies, then signs in with an httpOnly SameSite=Lax session cookie", async () => {
    await signUp();
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    await get(linkFrom(firstMail()));
    const res = await signIn();
    expect(res.ok).toBe(true);
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(res.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
  });

  it("resets the password and revokes existing sessions", async () => {
    const { userId } = await signUpVerifyAndSignIn();
    await requestReset();
    await vi.waitFor(() =>
      expect(lastMailTo("ana@example.com").subject).toBe("Restablece tu contraseña de danance"),
    );
    const token = tokenFrom(lastMailTo("ana@example.com"));
    expect((await resetPassword(token, "otra-clave-muy-larga")).ok).toBe(true);
    expect(await countSessions(userId)).toBe(0);
    expect((await signIn({ password: "otra-clave-muy-larga" })).ok).toBe(true);
  });

  it("rate limits sign-in per cf-connecting-ip", async () => {
    for (let i = 0; i < AUTH_RATE_LIMITS.signIn.max; i++) {
      const res = await signIn({ ip: "203.0.113.7", password: "wrong-password-123" });
      expect(res.status).not.toBe(429);
    }
    expect((await signIn({ ip: "203.0.113.7" })).status).toBe(429);
    expect((await signIn({ ip: "203.0.113.8" })).status).not.toBe(429);
  });
});

// These drive Better Auth's real account-linking code (the same `linkAccount` the Google
// callback calls once Google says the email is verified), so the hook is tested in place
// without a network round trip to Google.
describe("pre-hijacking defense on social link", () => {
  let restoreFetch: () => void;
  let logLines: string[];

  function buildAuth(db: Db): Auth {
    logLines = [];
    // Array-backed sink: lets the test read what the logger wrote.
    const logger = createLogger({ level: "warn", destination: { write: (l) => logLines.push(l) } });
    return createAuth({ db, env: testEnv(), mailer: createMemoryMailer(), logger });
  }

  async function linkGoogle(auth: Auth, userId: string) {
    // `$context` resolves to Better Auth's internals; `internalAdapter` wraps every write
    // with the database hooks, exactly as during a real OAuth callback.
    const ctx = await auth.$context;
    return ctx.internalAdapter.linkAccount({ userId, providerId: "google", accountId: "g-123" });
  }

  beforeEach(async () => {
    await resetDb();
    restoreFetch = stubTurnstile();
  });

  afterEach(() => restoreFetch());

  it("removes the unverified password and sessions before linking Google", async () => {
    const auth = buildAuth(testDb());
    const user = await createTestUser({
      emailVerified: false,
      withPassword: true,
      withSession: true,
    });

    await linkGoogle(auth, user.id);

    expect(await providerIdsOf(user.id)).toEqual(["google"]);
    expect(await countSessions(user.id)).toBe(0);
    expect((await findUser(user.id))?.emailVerified).toBe(true);
    // The squatter's password no longer opens the account.
    const { signIn } = authRequests(auth, testEnv());
    const res = await signIn({ email: user.email, password: TEST_USER_PASSWORD });
    expect(res.ok).toBe(false);
    // Audit log names the user id, never the email.
    const warning = logLines.map((l) => JSON.parse(l)).find((l) => l.userId === user.id);
    expect(warning?.msg).toBe("neutralized unverified password account on social link");
    expect(logLines.join("\n")).not.toContain(user.email);
  });

  it("creates no Google link when the defense fails (fails closed)", async () => {
    // A Proxy wraps the real db and breaks only `transaction`, which the hook uses and
    // Better Auth's pg adapter does not, so just the defense fails.
    const real = testDb();
    const broken = new Proxy(real, {
      get(target, prop, receiver) {
        if (prop === "transaction") return () => Promise.reject(new Error("db unavailable"));
        return Reflect.get(target, prop, receiver);
      },
    });
    const auth = buildAuth(broken);
    const user = await createTestUser({ emailVerified: false, withPassword: true });

    await expect(linkGoogle(auth, user.id)).rejects.toThrow("db unavailable");

    expect(await providerIdsOf(user.id)).toEqual(["credential"]);
    expect((await findUser(user.id))?.emailVerified).toBe(false);
  });
});
