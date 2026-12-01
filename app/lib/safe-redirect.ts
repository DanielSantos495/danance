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
