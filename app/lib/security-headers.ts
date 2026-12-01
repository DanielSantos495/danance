// No imports on purpose: server.ts (run by plain Node, no path aliases) imports this file
// too, so the Express server and React Router apply exactly the same headers.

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
