import { createCookie } from "react-router";
import { z } from "zod";
import { THEMES, type Theme } from "@/domain/settings/settings";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

// Built per call (not once at import) so `Secure` follows the current BETTER_AUTH_URL.
// Reading process.env directly keeps this helper free of the container (and the database),
// so it is cheap to unit test; the container already validated the variable at boot.
function themeCookie() {
  return createCookie("theme", {
    // httpOnly: page JavaScript cannot read or change it. The server renders the theme
    // into <html data-theme>, so no inline script is needed to apply it (CSP-friendly).
    httpOnly: true,
    // SameSite=Lax: sent on normal navigations to our site, not on cross-site POSTs.
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_IN_SECONDS,
    // Secure: only sent over https, so it never travels in clear text in production.
    secure: (process.env.BETTER_AUTH_URL ?? "").startsWith("https:"),
  });
}

const themeSchema = z.enum(THEMES);

// The cookie's valid theme, or null when it is missing or invalid.
async function readThemeCookie(request: Request): Promise<Theme | null> {
  // A cookie is user input like any other: anyone can edit it in devtools, so validate it.
  const raw: unknown = await themeCookie().parse(request.headers.get("cookie"));
  const parsed = themeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The theme stored in the request's `theme` cookie; missing or invalid values give "system". */
export async function readTheme(request: Request): Promise<Theme> {
  return (await readThemeCookie(request)) ?? "system";
}

/** A `Set-Cookie` header value that stores `theme` for one year. */
export function themeCookieHeader(theme: Theme): Promise<string> {
  return themeCookie().serialize(theme);
}

/**
 * For signed-in users the saved setting is the source of truth. Returns the `Set-Cookie`
 * value that brings the request's cookie in line with `saved`, or null when it already is.
 */
// The cookie is only a cache of the database value: a new device (or a cleared cookie) gets
// it re-sent here, and the next server render uses it.
export async function syncThemeCookie(request: Request, saved: Theme): Promise<string | null> {
  return (await readThemeCookie(request)) === saved ? null : themeCookieHeader(saved);
}
