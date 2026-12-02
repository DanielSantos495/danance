import { isRouteErrorResponse } from "react-router";
import type { Container } from "@/composition/container";

/**
 * Logs an error React Router caught while serving `request` (the body of `handleError` in
 * entry.server.tsx). Skips noise: requests the browser aborted and 404s (scanners probing
 * random URLs would otherwise flood the logs with stack traces).
 */
// Pick<T, K>: only the `error` method of the logger, so a test can pass a tiny fake.
export function logServerError(
  logger: Pick<Container["logger"], "error">,
  error: unknown,
  request: Request,
): void {
  if (request.signal.aborted) return;
  if (isRouteErrorResponse(error) && error.status === 404) return;
  // React Router wraps thrown errors in an error response; the original sits in `.error`.
  const inner = isRouteErrorResponse(error) ? (error as { error?: unknown }).error : undefined;
  const { pathname } = new URL(request.url);
  // Path only: query strings can hold email-verification and password-reset tokens.
  // `err` goes through the pino serializer that drops database query params.
  logger.error(
    { err: inner ?? error, method: request.method, path: pathname },
    "unhandled request error",
  );
}
