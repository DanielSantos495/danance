import { redirect } from "react-router";
import { z } from "zod";
import { getContainer } from "@/composition/container";
import { THEMES } from "@/domain/settings/settings";
import { safeRedirectPath } from "~/lib/safe-redirect";
import { getSessionWithHeaders } from "~/lib/session.server";
import { themeCookieHeader } from "~/lib/theme.server";
import type { Route } from "./+types/theme";

const formSchema = z.object({
  theme: z.enum(THEMES),
  redirectTo: z.string().optional(),
});

// Action-only resource route for the theme switcher (works for signed-out visitors too).
export async function action({ request }: Route.ActionArgs) {
  const parsed = formSchema.safeParse(Object.fromEntries(await request.formData()));
  // Anything but light/dark/system is a tampered request: 400, nothing stored.
  if (!parsed.success) return new Response("Invalid theme", { status: 400 });
  const { theme, redirectTo } = parsed.data;

  const headers = new Headers();
  // The cookie drives server rendering on the next request (no flash of the wrong theme).
  headers.append("Set-Cookie", await themeCookieHeader(theme));

  const { user, setCookie } = await getSessionWithHeaders(request);
  for (const cookie of setCookie) headers.append("Set-Cookie", cookie);
  // Signed in: also save it in the user's settings. That saved value is the source of truth:
  // the app layout re-sends this cookie from it on any device that lacks it or differs.
  if (user) await getContainer().settings.updateSettings(user.id, { theme });

  // Post/Redirect/Get: answering a POST with a redirect means a browser refresh repeats
  // the GET, not the form submission. `redirectTo` is user input, hence safeRedirectPath.
  return redirect(safeRedirectPath(redirectTo), { headers });
}
