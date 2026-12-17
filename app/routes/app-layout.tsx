import { LogOut } from "lucide-react";
import { data, Form, NavLink, Outlet, redirect } from "react-router";
import { getContainer } from "@/composition/container";
import { Brand } from "~/components/brand";
import { ThemeSwitcher } from "~/components/theme-switcher";
import { Button } from "~/components/ui/button";
import { es } from "~/i18n/es";
import type { AppOutletContext } from "~/lib/app-context";
import { useRootData } from "~/lib/root-data";
import { pagePathFor } from "~/lib/safe-redirect";
import { getSessionWithHeaders } from "~/lib/session.server";
import { syncThemeCookie } from "~/lib/theme.server";
import { cn } from "~/lib/utils";
import type { Route } from "./+types/app-layout";

// Runs before every protected page renders (on the server for a full page load, and over
// fetch for client navigations), so no private page can render without a session.
export async function loader({ request }: Route.LoaderArgs) {
  const { user, setCookie } = await getSessionWithHeaders(request);
  // Sliding session: Better Auth may have extended the session and re-issued its cookie.
  // Forward every Set-Cookie on whatever we answer, or active users get logged out when the
  // original expiry passes. React Router copies loader Set-Cookie headers onto the page.
  const headers = new Headers();
  for (const cookie of setCookie) headers.append("Set-Cookie", cookie);
  if (!user) {
    // pagePathFor: a client navigation arrives as "/ajustes.data"; remember "/ajustes".
    const next = encodeURIComponent(pagePathFor(new URL(request.url)));
    throw redirect(`/ingresar?next=${next}`, { headers });
  }
  // The saved theme wins over the cookie (a new device has none): re-send the cookie when
  // it is missing or stale, so the next server render paints the user's theme. Only when the
  // user saved one: otherwise the default ("system") would erase a theme picked signed out.
  const saved = await getContainer().settings.findSettings(user.id);
  const themeCookie = saved ? await syncThemeCookie(request, saved.theme) : null;
  if (themeCookie) headers.append("Set-Cookie", themeCookie);
  // data(): like returning a plain object, but lets us attach response headers too.
  return data({ user }, { headers });
}

const NAV_ITEMS = [
  { to: "/", label: es.nav.home, end: true },
  { to: "/ingresos", label: es.nav.incomes, end: false },
  { to: "/gastos", label: es.nav.expenses, end: false },
  { to: "/presupuestos", label: es.nav.budgets, end: false },
  { to: "/ahorros", label: es.nav.savings, end: false },
  { to: "/ajustes", label: es.nav.settings, end: false },
] as const;

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const { theme } = useRootData();
  const context: AppOutletContext = { user: loaderData.user };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        {/* Phones: brand + actions on the first row, the nav below at full width.
            From 640px (sm) everything shares one row. */}
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Brand />
          {/* overflow-x-auto: six links are wider than a phone, so the nav scrolls sideways
              inside its own strip. Without it the page itself grows wider than the screen
              and mobile browsers zoom everything out. min-w-0 lets the flex item shrink. */}
          <nav
            aria-label={es.nav.label}
            className="order-last w-full min-w-0 overflow-x-auto sm:order-none sm:w-auto"
          >
            <ul className="flex w-max items-center gap-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  {/* NavLink sets aria-current="page" on the active link; we style that. */}
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={cn(
                      "inline-flex h-8 items-center rounded-md px-3 text-sm whitespace-nowrap font-medium text-muted-foreground transition-colors outline-none",
                      "hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                      "aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground",
                    )}
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeSwitcher current={theme} />
            {/* A real form POST: signing out changes state, so it must never be a GET link
                (a prefetching browser or an <img src="/salir"> could log the user out). */}
            <Form method="post" action="/salir">
              <Button type="submit" variant="ghost" size="lg">
                <LogOut aria-hidden="true" />
                {es.nav.signOut}
              </Button>
            </Form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet context={context} />
      </main>
    </div>
  );
}
