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
    },
    options.destination,
  );
}

export type Logger = pino.Logger;
