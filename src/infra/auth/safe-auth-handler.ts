import { redactPath } from "../http/request-logger.ts";
import type { Logger } from "../logging/logger.ts";

type Handler = (request: Request) => Promise<Response>;

/**
 * Wraps Better Auth's HTTP `handler` so an unexpected error (a failed database query, a
 * library bug) is logged through pino and answered with a generic 500, instead of escaping.
 * Requires `onAPIError: { throw: true }` in the Better Auth options: without it, better-call
 * catches the error first and prints it, query params included, with `console.error`.
 */
export function safeAuthHandler(handler: Handler, logger: Pick<Logger, "error">): Handler {
  return async (request) => {
    try {
      return await handler(request);
    } catch (err) {
      // Path only, never the query string (email links carry tokens in it), and redacted: the
      // reset link puts its token in the path itself. `err` goes through the pino serializer
      // that drops the database query params (tokens, emails).
      const path = redactPath(new URL(request.url).pathname);
      logger.error({ err, method: request.method, path }, "auth request failed");
      // Same shape as Better Auth's own error bodies ({ message, code }), so the browser
      // client handles it like any other auth error. Nothing from `err` reaches the browser.
      return Response.json(
        { message: "Internal Server Error", code: "INTERNAL_SERVER_ERROR" },
        { status: 500, headers: { "cache-control": "no-store" } },
      );
    }
  };
}
