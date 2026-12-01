/**
 * Creates a CSP nonce: 16 random bytes in base64. A nonce ("number used once") is a
 * per-response secret; only <script> tags carrying it may run, so an injected script
 * (XSS) without the nonce is blocked by the browser.
 */
export function createNonce(): string {
  // crypto.getRandomValues is a CSPRNG (cryptographically secure); Math.random is not.
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
}

/**
 * Builds the Content-Security-Policy header value: an allowlist telling the browser which
 * origins may load scripts, frames, images... Think of it as a firewall inside the browser.
 */
export function buildContentSecurityPolicy(nonce: string, options: { https: boolean }): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
    // Tailwind/React inline `style` attributes need 'unsafe-inline'; scripts stay strict.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-src https://challenges.cloudflare.com",
    // Replaces X-Frame-Options for modern browsers: nobody may embed us (clickjacking).
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self' https://accounts.google.com",
    "object-src 'none'",
  ];
  // Only valid when the site is served over HTTPS; on http://localhost it would break it.
  if (options.https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
