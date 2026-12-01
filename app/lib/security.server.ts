import type { MiddlewareFunction } from "react-router";
import { getContainer } from "@/composition/container";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defense (cross-site request forgery: another site makes the victim's browser send
 * a state-changing request with their cookies). Mutating requests must come from our own
 * origin. Browsers always send `Origin` on cross-site POSTs and `Sec-Fetch-Site` cannot be
 * forged by page scripts, so checking them replaces CSRF tokens here.
 */
export function isSameOriginRequest(request: Request, appOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  if (origin !== null) return origin === appOrigin;
  // No Origin (some same-origin requests omit it): fall back to the fetch-metadata header.
  const site = request.headers.get("sec-fetch-site");
  return site === "same-origin" || site === "none";
}

/**
 * Adds the baseline security headers. Mutates `headers` in place (Headers is a mutable map).
 * @param options.https Send HSTS only over HTTPS; on http it would be ignored or harmful.
 */
export function applySecurityHeaders(headers: Headers, options: { https: boolean }): void {
  // `private, no-store`: neither the browser nor shared proxies/CDNs may keep a copy. Pages
  // here show one user's finances, so a cached copy could leak after sign-out. Routes that
  // pick their own policy win.
  if (!headers.has("cache-control")) headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("X-Frame-Options", "DENY");
  // HSTS: after one HTTPS visit the browser refuses plain http for a year (no downgrade).
  if (options.https) {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
}

/**
 * React Router server middleware: code that wraps every request. Code before `next()` runs
 * on the way in (like an Express middleware), code after it sees the finished Response.
 */
export const securityMiddleware: MiddlewareFunction<Response> = async ({ request }, next) => {
  const { BETTER_AUTH_URL } = getContainer().env;
  const appOrigin = new URL(BETTER_AUTH_URL).origin;

  // Short-circuit: returning without calling next() stops the request before any action runs.
  if (!isSameOriginRequest(request, appOrigin)) {
    const forbidden = new Response("Forbidden", { status: 403 });
    applySecurityHeaders(forbidden.headers, { https: appOrigin.startsWith("https:") });
    return forbidden;
  }

  const response = await next();
  applySecurityHeaders(response.headers, { https: appOrigin.startsWith("https:") });
  return response;
};
