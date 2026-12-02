import type { MiddlewareFunction } from "react-router";
import { getContainer } from "@/composition/container";
import { applySecurityHeaders } from "./security-headers";

// Re-exported so callers (and tests) keep one import path for the security helpers.
export { applySecurityHeaders };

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
