/**
 * Builds the JSON response for a health endpoint.
 * @param checks Named dependency checks (e.g. `database`); `true` means healthy.
 * @returns 200 when every check passes, 503 when at least one fails.
 */
export function healthResponse(checks: Record<string, boolean>): Response {
  // `Object.values(...).every(...)` is vacuously true for `{}`, so an app with no
  // dependencies yet reports "ok".
  const healthy = Object.values(checks).every(Boolean);
  // Response.json is a web-standard API (the same `Response` as in `fetch`), so this
  // helper runs on Node and is trivial to unit-test without starting a server.
  // 503 tells load balancers and uptime monitors to treat the instance as unavailable.
  return Response.json(
    { status: healthy ? "ok" : "degraded", checks },
    { status: healthy ? 200 : 503 },
  );
}
