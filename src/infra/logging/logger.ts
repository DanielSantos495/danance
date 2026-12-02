import pino from "pino";
import type { Env } from "../config/env.ts";

// Keys whose values must never reach a log line. A path like `*.token` matches that key
// one level down (`{ user: { token } }`), and `token` alone matches the top level.
const SENSITIVE_KEYS = ["apiKey", "token", "password", "secret", "plaintext", "ciphertext"];

export const REDACT_PATHS: string[] = [
  ...SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`]),
  "headers.cookie",
  "headers.authorization",
  "*.headers.cookie",
  "*.headers.authorization",
];

// Drizzle's DrizzleQueryError message is `Failed query: <sql>\nparams: <values>`. The values
// are user data (a session token, an email), so they must be cut before the line is written.
const PARAMS_MARKER = "\nparams:";

type ErrorLike = { message: string; stack?: string; cause?: unknown; params?: unknown };

// Type guard: a function whose return type `value is ErrorLike` tells TypeScript that, inside
// an `if (isErrorLike(x))`, x has a string `message` (narrowing from `unknown`).
function isErrorLike(value: unknown): value is ErrorLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { message?: unknown }).message === "string"
  );
}

function causeOf(error: ErrorLike): ErrorLike | undefined {
  return isErrorLike(error.cause) ? error.cause : undefined;
}

// The error itself and every `cause` below it, stopping on a loop (a.cause.cause === a).
function causeChain(error: ErrorLike): ErrorLike[] {
  const chain: ErrorLike[] = [];
  for (let link: ErrorLike | undefined = error; link && !chain.includes(link); ) {
    chain.push(link);
    link = causeOf(link);
  }
  return chain;
}

function withoutParams(message: string): string {
  const index = message.indexOf(PARAMS_MARKER);
  return index === -1 ? message : message.slice(0, index);
}

// Cuts every "\nparams: ..." run out of any text: up to the next stack frame ("\n    at ")
// or cause ("\ncaused by:"), or to the end. Errs on the side of cutting too much.
function scrubText(text: string): string {
  let result = text;
  for (let start = result.indexOf(PARAMS_MARKER); start !== -1; ) {
    const ends = ["\n    at ", "\ncaused by:"]
      .map((marker) => result.indexOf(marker, start + 1))
      .filter((index) => index !== -1);
    const end = ends.length > 0 ? Math.min(...ends) : result.length;
    result = result.slice(0, start) + result.slice(end);
    start = result.indexOf(PARAMS_MARKER);
  }
  return result;
}

/**
 * A copy of a JSON-like value where every string loses its "\nparams: ..." text and every
 * `params` key is gone. For log fields that are not errors (see serializeError for those).
 */
// Recursion with a `depth` cap: stops runaway nesting (a log line never needs many levels).
export function scrubQueryParams(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (typeof value !== "object" || value === null || depth > 8) return value;
  if (Array.isArray(value)) return value.map((item) => scrubQueryParams(item, depth + 1));
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== "params") copy[key] = scrubQueryParams(item, depth + 1);
  }
  return copy;
}

/**
 * pino `err` serializer: pino's standard one, plus a rule for failed database queries. It
 * keeps the SQL (placeholders like $1, no values), drops `params` (and any text after a
 * "params:" marker, wherever a wrapping error copied it), and keeps only the cause's `code`
 * and `message` (a pg error also carries `detail`, which may quote values).
 */
export function serializeError(err: unknown): unknown {
  const standard = pino.stdSerializers.err(err as Error);
  if (!isErrorLike(err)) return standard;
  const chain = causeChain(err);
  const leaks =
    chain.some((link) => "params" in link) || JSON.stringify(standard).includes("\\nparams:");
  if (!leaks) return standard;

  // A scrubbed plain copy of everything pino serialized (extra fields like `body` included).
  const safe = scrubQueryParams({ ...(standard as object) }) as Record<string, unknown>;
  // Rebuild what pino joined across the cause chain, cleaning each link on its own, so the
  // cause messages after a link's params survive (scrubText alone would cut them).
  safe.message = chain.map((link) => withoutParams(link.message)).join(": ");
  if ("params" in err) {
    const cause = causeOf(err);
    if (cause) {
      const code = (cause as { code?: unknown }).code;
      safe.cause = { code, message: withoutParams(cause.message) };
    }
  }
  return safe;
}

/**
 * Builds the app logger. Structured logging: each call emits one JSON object per line,
 * which log tools (Railway, Datadog) can filter by field, unlike free-text console.log.
 * @param options.destination Where lines go; tests pass an array-backed sink.
 */
export function createLogger(options: {
  level: Env["LOG_LEVEL"];
  destination?: { write(line: string): void };
}): pino.Logger {
  return pino(
    {
      level: options.level,
      // Redaction replaces the value with "[Redacted]" before the line is serialized,
      // so a careless `logger.info({ req })` cannot leak credentials.
      redact: { paths: REDACT_PATHS, censor: "[Redacted]" },
      // Serializers transform one key's value before it is written; `err` is where errors go.
      serializers: { err: serializeError },
    },
    options.destination,
  );
}

export type Logger = pino.Logger;
