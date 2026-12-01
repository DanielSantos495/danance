import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";
import { getContainer } from "@/composition/container";
import { es } from "~/i18n/es";
import { securityMiddleware } from "~/lib/security.server";
import { readTheme } from "~/lib/theme.server";
import type { Route } from "./+types/root";
import "./app.css";

/** Data every page can read: the theme to render and the public (non-secret) config. */
// Root loader: runs on the server for every document request, before any HTML is sent, so
// the theme is known while rendering <html> (like Liquid reading a cookie in theme.liquid).
export async function loader({ request }: Route.LoaderArgs) {
  const { env } = getContainer();
  return {
    theme: await readTheme(request),
    // Only public values: the Turnstile SITE key is meant for browsers; the secret never is.
    publicConfig: {
      turnstileSiteKey: env.TURNSTILE_SITE_KEY,
      googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    },
  };
}

export function Layout({ children }: { children: React.ReactNode }) {
  // Layout also wraps the error page, when the root loader may not have run, so its data
  // can be undefined: fall back to the OS preference.
  const data = useRouteLoaderData<typeof loader>("root");
  return (
    <html lang="es-CO" data-theme={data?.theme ?? "system"}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="min-h-dvh">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title: string = es.errors.title;
  let details: string = es.errors.unexpected;
  let stack: string | undefined;

  if (isRouteErrorResponse(error) && error.status === 404) {
    title = es.errors.notFoundTitle;
    details = es.errors.notFound;
  } else if (import.meta.env.DEV && error instanceof Error) {
    // Only in development: real error text can reveal internals to visitors.
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="font-heading text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{details}</p>
      <Link to="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        {es.errors.backHome}
      </Link>
      {stack && (
        <pre className="w-full overflow-x-auto rounded-lg bg-muted p-4 text-xs">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}

// Server middleware: runs for every document, `.data` and resource-route request. Applies the
// origin check (CSRF) and the security headers (see app/lib/security.server.ts).
export const middleware = [securityMiddleware];
