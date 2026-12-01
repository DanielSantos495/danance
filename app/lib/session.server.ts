// `.server.ts` suffix: React Router refuses to bundle this file into browser code, so the
// session lookup (and the database behind it) can never leak into the client bundle.
import { redirect } from "react-router";
import { getContainer } from "@/composition/container";

/** The signed-in user, trimmed to what pages need. */
export type SessionUser = { id: string; name: string; email: string };

/**
 * Reads the session cookie from the request and returns its user, or null when signed out.
 */
// Cookie-based session: the browser sends the `httpOnly` cookie automatically with each
// request; Better Auth looks up the matching session row, so JavaScript in the page never
// sees the token (unlike a token kept in localStorage).
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  const result = await getContainer().auth.api.getSession({ headers: request.headers });
  if (!result) return null;
  const { id, name, email } = result.user;
  return { id, name, email };
}

/**
 * Like `getSessionUser`, but for protected pages: when signed out it throws a redirect to
 * `/ingresar?next=<current path and query>` so the user returns here after signing in.
 */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getSessionUser(request);
  if (user) return user;
  const url = new URL(request.url);
  // Only the path+query goes into `next`, never a full URL, so the sign-in page can't be
  // turned into an open redirect to another site.
  const next = encodeURIComponent(`${url.pathname}${url.search}`);
  // Throwing a Response from a loader stops it right here; React Router sends the redirect,
  // like `return redirect()` but usable from inside a helper function.
  throw redirect(`/ingresar?next=${next}`);
}
