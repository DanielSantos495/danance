import { Outlet, redirect } from "react-router";
import { Brand } from "~/components/brand";
import { es } from "~/i18n/es";
import { getSessionUser } from "~/lib/session.server";
import type { Route } from "./+types/auth-layout";

// The layout's loader runs on every request to any of its child pages, so the "signed-in
// users skip the sign-in pages" rule lives in one place instead of in five loaders.
export async function loader({ request }: Route.LoaderArgs) {
  if (await getSessionUser(request)) throw redirect("/");
  return null;
}

export default function AuthLayout() {
  return (
    // Mobile-first: one column at the top on phones; centered in the window from 640px up.
    <div className="flex min-h-dvh flex-col items-center bg-[radial-gradient(ellipse_at_top,var(--color-accent),transparent_60%)] px-4 py-10 sm:justify-center">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Brand />
          <p className="text-sm text-muted-foreground">{es.app.tagline}</p>
        </div>
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
