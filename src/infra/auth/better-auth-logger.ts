import type { BetterAuthOptions } from "better-auth";
import { type Logger, scrubQueryParams } from "../logging/logger.ts";

const isError = (value: unknown): value is Error => value instanceof Error;

/**
 * Better Auth `logger` option that sends its logs through our pino logger. Its default
 * logger writes straight to the console, which skips pino's redaction and printed the
 * session token of a failed query in clear text.
 */
// NonNullable<T["key"]>: pick one option's type out of the library's config type, minus
// `undefined`, so this object must match exactly what Better Auth expects.
export function betterAuthLogger(logger: Logger): NonNullable<BetterAuthOptions["logger"]> {
  return {
    log(level, message, ...args) {
      // The first Error argument goes under `err`, so the params-stripping serializer runs.
      const err = args.find(isError);
      const extra = args.filter((arg) => arg !== err).map((arg) => scrubQueryParams(arg));
      const fields = extra.length > 0 ? { err, args: extra } : { err };
      // Better Auth's levels (debug, info, warn, error) have pino methods of the same name.
      logger[level](fields, String(scrubQueryParams(message)));
    },
  };
}
