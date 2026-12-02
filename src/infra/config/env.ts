import { z } from "zod";

export type AppEnv = "development" | "test" | "e2e" | "production";

// Cloudflare publishes dummy Turnstile secrets that always pass or always fail; their
// prefixes are `1x` (pass), `2x` (fail) and `3x` (token already spent). Production must
// never run with one, or the bot check would be a no-op.
const TURNSTILE_TEST_SECRET = /^[123]x/;

// A 32-byte key encodes to exactly 44 base64 characters (43 + one `=` pad).
const BASE64_32_BYTES = /^[A-Za-z0-9+/]{43}=$/;

// Secrets that are public because they sit in the repo (.env.example and .env.e2e). They are
// fine for local and E2E runs, but in production anyone who read the repo could forge
// sessions or decrypt stored API keys, so boot must refuse them.
const PUBLISHED_AUTH_SECRETS = new Set([
  "replace-with-openssl-rand-base64-32",
  "e2e-only-secret-not-used-anywhere-else-000000",
]);
const PUBLISHED_ENCRYPTION_KEYS = new Set(["4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uI="]);

// Zod schema: describes the shape of the raw strings in process.env AND converts them
// (e.g. base64 text -> Uint8Array). `parse` either returns clean typed data or throws.
const schema = z
  .object({
    APP_ENV: z.enum(["development", "test", "e2e", "production"]),
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
    DATA_ENCRYPTION_KEY: z
      .string()
      .regex(BASE64_32_BYTES, "must be base64 that decodes to exactly 32 bytes")
      .transform((value) => new Uint8Array(Buffer.from(value, "base64"))),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    MAIL_TRANSPORT: z.enum(["resend", "outbox"]),
    MAIL_FROM: z.string().min(1),
    RESEND_API_KEY: z.string().optional(),
    OUTBOX_DIR: z.string().default(".tmp/outbox"),
    TURNSTILE_SITE_KEY: z.string().min(1),
    TURNSTILE_SECRET_KEY: z.string().min(1),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  })
  // superRefine = cross-field rules that need to see several keys at once.
  .superRefine((env, ctx) => {
    const problem = (key: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [key], message });

    if (env.MAIL_TRANSPORT === "resend" && !env.RESEND_API_KEY) {
      problem("RESEND_API_KEY", "is required when MAIL_TRANSPORT=resend");
    }
    if (env.APP_ENV === "production") {
      if (env.MAIL_TRANSPORT !== "resend") {
        problem("MAIL_TRANSPORT", "must be resend in production");
      }
      if (!env.BETTER_AUTH_URL.startsWith("https:")) {
        problem("BETTER_AUTH_URL", "must use https in production");
      }
      if (TURNSTILE_TEST_SECRET.test(env.TURNSTILE_SECRET_KEY)) {
        problem("TURNSTILE_SECRET_KEY", "must not be a Cloudflare test secret in production");
      }
      if (PUBLISHED_AUTH_SECRETS.has(env.BETTER_AUTH_SECRET)) {
        problem("BETTER_AUTH_SECRET", "must not be a value published in the repo in production");
      }
      // The key was already decoded by its transform above, so compare it re-encoded.
      const encryptionKey = Buffer.from(env.DATA_ENCRYPTION_KEY).toString("base64");
      if (PUBLISHED_ENCRYPTION_KEYS.has(encryptionKey)) {
        problem("DATA_ENCRYPTION_KEY", "must not be a value published in the repo in production");
      }
    }
  });

/** The validated, typed configuration of the app. `DATA_ENCRYPTION_KEY` is already decoded. */
export type Env = z.output<typeof schema>;

/** Thrown by `parseEnv`. Its message names the offending keys, never their values. */
export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/**
 * Validates raw environment variables (fail fast at boot instead of crashing later in
 * the middle of a request). Empty strings count as "not set".
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = schema.safeParse(cleaned);
  if (result.success) return result.data;

  // Only keys and our own rule text go in the message: secrets must not leak into logs.
  const lines = result.error.issues.map(
    (issue) => `- ${issue.path.join(".") || "(root)"}: ${issue.message}`,
  );
  throw new EnvError(`Invalid environment configuration:\n${lines.join("\n")}`);
}

let cached: Env | undefined;

/** Parses `process.env` once and reuses the result (memoization). */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
