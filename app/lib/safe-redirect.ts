// Any ASCII control character (tab, newline...). Browsers silently strip some of them from
// URLs, so "/\t/evil.com" would turn into the protocol-relative "//evil.com".
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control chars is the point.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * Returns `value` when it is a path inside this app ("/ajustes?x=1"), otherwise `fallback`.
 * Use it on every user-controlled redirect target, such as the `next` query param.
 */
// Open redirect: if /ingresar?next=https://evil.com sent users wherever `next` says, a
// phishing email could use our trusted domain as a springboard to a fake login page.
// Only same-site paths pass: one leading "/", never "//" (protocol-relative URL) and never
// "/\" (browsers treat a backslash like "/", so "/\evil.com" also leaves the site).
export function safeRedirectPath(value: unknown, fallback = "/"): string {
  // `unknown` (not `any`): TypeScript forces the typeof check before we can use the string.
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  if (CONTROL_CHARS.test(value)) return fallback;
  return value;
}

/**
 * The page path ("/ajustes?tab=ia") behind a request URL, for the `next` param of a
 * sign-in redirect.
 */
// Single fetch: when React Router navigates on the client, loaders run through a data
// request to "<path>.data" ("/_.data" for the home page) plus an internal `_routes`
// param. A redirect thrown from that request must remember the page, not the data URL:
// otherwise the user lands on raw loader data after signing in or verifying their email.
export function pagePathFor(url: URL): string {
  let pathname = url.pathname;
  if (pathname === "/_.data") pathname = "/";
  else if (pathname.endsWith(".data")) pathname = pathname.slice(0, -".data".length);
  const params = new URLSearchParams(url.search);
  params.delete("_routes");
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}
