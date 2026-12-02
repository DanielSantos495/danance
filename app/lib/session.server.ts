// `.server.ts` suffix: React Router refuses to bundle this file into browser code, so the
// session lookup (and the database behind it) can never leak into the client bundle.
import { redirect } from "react-router";
import { getContainer } from "@/composition/container";
import { pagePathFor } from "./safe-redirect";

/** The signed-in user, trimmed to what pages need. */
export type SessionUser = { id: string; name: string; email: string };

/**
 * Reads the session cookie and returns its user (or null) plus every `Set-Cookie` value
 * Better Auth wants sent back. Loaders must forward `setCookie` on their response.
 */
// Sliding session: once a session is older than `updateAge`, Better Auth extends its expiry
// and re-issues the cookie in a Set-Cookie header. `returnHeaders: true` hands us that
// header; dropping it would log active users out on a fixed schedule anyway.
// Cookie-based session: the browser sends the `httpOnly` cookie automatically with each
// request, so JavaScript in the page never sees the token (unlike localStorage).
export async function getSessionWithHeaders(
  request: Request,
): Promise<{ user: SessionUser | null; setCookie: string[] }> {
  const { headers, response } = await getContainer().auth.api.getSession({
    headers: request.headers,
    returnHeaders: true,
  });
  // getSetCookie() keeps each cookie separate; `get("set-cookie")` would join them with
  // commas, which breaks because cookie dates contain commas too.
  const setCookie = headers.getSetCookie();
  if (!response) return { user: null, setCookie };
  const { id, name, email } = response.user;
  return { user: { id, name, email }, setCookie };
}

/** The signed-in user, or null when signed out. Ignores any refreshed cookie. */
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  return (await getSessionWithHeaders(request)).user;
}

/**
 * Like `getSessionUser`, but for protected pages: when signed out it throws a redirect to
 * `/ingresar?next=<current path and query>` so the user returns here after signing in.
 */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (user) return user;
  // `next` carries only this app's page path+query (never the "*.data" URL of a client
  // navigation). It is still user-controllable, so the sign-in page must accept it only
  // when it starts with a single "/" (not "//" or a full URL), or it becomes an open
  // redirect to another site.
  const next = encodeURIComponent(pagePathFor(new URL(request.url)));
  // Throwing a Response from a loader stops it right here; React Router sends the redirect,
  // like `return redirect()` but usable from inside a helper function.
  throw redirect(`/ingresar?next=${next}`);
}
