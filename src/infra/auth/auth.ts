import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { captcha } from "better-auth/plugins";
import type { Mailer, MailMessage } from "../../ports/mailer.ts";
import type { Env } from "../config/env.ts";
import type { Db } from "../db/client.ts";
import { newId } from "../db/id.ts";
import * as schema from "../db/schema/auth.ts";
import { passwordResetEmail, verificationEmail } from "../email/templates/auth-emails.ts";
import type { Logger } from "../logging/logger.ts";
import { betterAuthLogger } from "./better-auth-logger.ts";
import { captchaOptions } from "./captcha-options.ts";
import { neutralizeUnverifiedCredentials } from "./neutralize-unverified-credentials.ts";
import { safeAuthHandler } from "./safe-auth-handler.ts";

/**
 * Per-IP limits for the endpoints attackers hammer: `window` is in seconds, `max` is how
 * many requests one IP may make inside it before getting HTTP 429.
 */
// `as const` freezes the literal values in the type (max: 5, not number), so tests can
// read the exact limit and nobody can mutate it at runtime by accident.
export const AUTH_RATE_LIMITS = {
  signIn: { window: 60, max: 5 },
  signUp: { window: 60, max: 3 },
  passwordReset: { window: 300, max: 3 },
} as const;

type AuthDeps = { db: Db; env: Env; mailer: Mailer; logger: Logger };

/**
 * Builds the Better Auth server: email+password with mandatory verification, password
 * reset, optional Google sign-in, Turnstile captcha and per-IP rate limits.
 */
export function createAuth({ db, env, mailer, logger }: AuthDeps) {
  // Fire-and-forget send: the HTTP response must not wait for the email provider. If it
  // did, "account exists" (slow, sends mail) vs "no account" (fast) would leak through
  // response timing (a timing attack). Failures are logged instead of thrown.
  const sendInBackground = (message: MailMessage, kind: string): void => {
    mailer.send(message).catch((err: unknown) => {
      logger.error({ err, kind }, "auth email delivery failed");
    });
  };

  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          // Always show Google's account chooser, so a shared browser never silently
          // signs into whichever Google account happens to be active.
          prompt: "select_account" as const,
        }
      : undefined;

  const auth = betterAuth({
    // Adapter: Better Auth speaks a generic "adapter" interface; this one translates its
    // calls into Drizzle queries against our own tables (ports and adapters again).
    database: drizzleAdapter(db, { provider: "pg", schema }),
    baseURL: env.BETTER_AUTH_URL,
    // Signs session cookies and tokens. Anyone holding it can forge sessions.
    secret: env.BETTER_AUTH_SECRET,
    // CSRF defense: state-changing requests whose Origin header is not listed here are
    // rejected, so another site cannot submit a sign-in form in the user's browser.
    trustedOrigins: [env.BETTER_AUTH_URL],
    // Route Better Auth's own logs through pino (redaction, no query params, JSON lines).
    logger: betterAuthLogger(logger),
    // Rethrow, don't print: for an unexpected (non-APIError) error, better-call's router would
    // otherwise `console.error` it, query params and all. With `throw`, it leaves
    // `auth.handler` and safeAuthHandler below logs it. APIErrors (4xx, and the 500s Better
    // Auth raises and logs itself) are still turned into their normal responses.
    onAPIError: { throw: true },

    emailAndPassword: {
      enabled: true,
      // Email verification: proves the person signing up owns the inbox. Until then no
      // session is issued, so a typo'd or someone else's address cannot be used.
      requireEmailVerification: true,
      // OWASP ASVS: length beats complexity rules; 128 caps the hashing cost per request.
      minPasswordLength: 12,
      maxPasswordLength: 128,
      // A reset usually means "someone may know my password": log out every device.
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, url }) => {
        const mail = { to: user.email, ...passwordResetEmail({ name: user.name, url }) };
        sendInBackground(mail, "password-reset");
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      // Signing in while unverified re-sends the link, so an expired link is never a dead end.
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }) => {
        const mail = { to: user.email, ...verificationEmail({ name: user.name, url }) };
        sendInBackground(mail, "verification");
      },
    },

    // The `google` key only exists when both env vars are set, so a
    // dev machine without Google credentials still boots with email+password only.
    socialProviders: google ? { google } : {},

    account: {
      accountLinking: {
        // Account linking: a Google sign-in with the same email joins the existing user
        // instead of creating a duplicate. It relies on Google's own `email_verified`
        // claim (no provider is trusted blindly) and never links a different email.
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        // Spec §5.1: when Google verified the email, the owner gets in with Google and the
        // squatter's unverified password stops working (our account.create.before hook
        // deletes it before the Google account row is stored). The library default (true) would refuse Google instead and push the
        // owner to the email link, which would make the attacker's password valid.
        // Deprecated in better-auth 1.7: revisit this on every upgrade.
        requireLocalEmailVerified: false,
      },
    },

    // Database hooks: callbacks Better Auth runs around its own writes, like a Shopify
    // webhook that fires when an order is created. Here: BEFORE an OAuth account row is
    // stored, apply the pre-hijacking defense (see neutralize-unverified-credentials.ts).
    databaseHooks: {
      account: {
        create: {
          // `before`, not `after`: the OAuth callback has no outer transaction, so an `after`
          // hook that failed would leave the Google link committed, and later Google sign-ins
          // would never re-run it. Failing here aborts the insert, so a retry runs it again
          // (fail closed: no link until the unproven password is gone).
          before: async (account) => {
            if (account.providerId === "credential") return;
            const result = await neutralizeUnverifiedCredentials(db, account);
            // Audit trail without personal data: the id is enough to investigate.
            if (result === "neutralized") {
              logger.warn(
                { userId: account.userId },
                "neutralized unverified password account on social link",
              );
            }
          },
        },
      },
    },

    // Rate limiting: caps requests per client IP per time window, which slows password
    // guessing and sign-up spam. Better Auth disables it outside production by default,
    // so it is forced on to behave the same in every environment (and in tests).
    rateLimit: {
      enabled: true,
      // In-process memory: correct only while one server instance runs. Revisit (move to
      // the database or Redis) before adding replicas, or each would count separately.
      storage: "memory",
      // Keys are endpoint paths without the `/api/auth` base path.
      customRules: {
        "/sign-in/email": AUTH_RATE_LIMITS.signIn,
        "/sign-up/email": AUTH_RATE_LIMITS.signUp,
        "/request-password-reset": AUTH_RATE_LIMITS.passwordReset,
      },
    },

    advanced: {
      ipAddress: {
        // Behind a proxy every request arrives from the proxy's IP, so the real client IP
        // must come from a header. Cloudflare sets `cf-connecting-ip` and overwrites any
        // client value, so it is trustworthy only for traffic that went through Cloudflare.
        // A direct hit on the Railway origin can send any value (and dodge the per-IP rate
        // limits) until the Phase 6 origin lock lets only Cloudflare in (spec §7.6).
        ipAddressHeaders: ["cf-connecting-ip"],
      },
      // Better Auth's tables use our UUIDv7 ids too, so every id in danance sorts by time.
      database: { generateId: () => newId() },
    },

    plugins: [
      // Captcha: the browser solves a Cloudflare Turnstile challenge and sends the token in
      // the `x-captcha-response` header; the server confirms it with Cloudflare before
      // sign-up, sign-in or a reset request runs. Stops scripted credential stuffing.
      captcha(captchaOptions(env)),
    ],
  });

  // Object spread with an override: same instance (api, options, $Infer...) but a `handler`
  // that catches what `onAPIError.throw` lets through. Every caller of auth.handler (the
  // /api/auth route, tests) gets the safe version; nobody can forget to wrap it.
  return { ...auth, handler: safeAuthHandler(auth.handler, logger) };
}

// ReturnType<typeof f>: derive the type from the function instead of writing it by hand,
// so `auth.api` keeps the exact endpoint types the plugins add.
export type Auth = ReturnType<typeof createAuth>;
