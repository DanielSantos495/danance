import { Monitor, Moon, Sun } from "lucide-react";
import { Form, useLocation } from "react-router";
import type { Theme } from "@/domain/settings/settings";
import { es } from "~/i18n/es";
import { cn } from "~/lib/utils";

const OPTIONS = [
  { value: "light", label: es.theme.light, Icon: Sun },
  { value: "dark", label: es.theme.dark, Icon: Moon },
  { value: "system", label: es.theme.system, Icon: Monitor },
] as const satisfies ReadonlyArray<{ value: Theme; label: string; Icon: typeof Sun }>;

/** Three buttons (Claro, Oscuro, Sistema) that post the chosen theme to /preferencias/tema. */
// Progressive enhancement: a plain HTML form with submit buttons. Without JavaScript the
// browser posts it and follows the redirect; with JavaScript React Router's <Form> does the
// same over fetch and re-runs the loaders, so <html data-theme> updates without a reload.
export function ThemeSwitcher({ current, className }: { current: Theme; className?: string }) {
  const location = useLocation();
  return (
    <Form
      method="post"
      action="/preferencias/tema"
      // preventScrollReset: changing the theme must not jump the page back to the top.
      preventScrollReset
      className={cn("flex items-center", className)}
    >
      {/* Come back to this same page after the action redirects. */}
      <input type="hidden" name="redirectTo" value={`${location.pathname}${location.search}`} />
      <fieldset className="flex items-center gap-0.5 rounded-lg border bg-muted/60 p-0.5">
        <legend className="sr-only">{es.theme.label}</legend>
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="submit"
            name="theme"
            value={value}
            // aria-pressed tells screen readers which toggle is on (the current theme).
            aria-pressed={current === value}
            title={label}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors outline-none",
              "hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
              "aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm",
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {/* Icon only on phones; the text stays for screen readers (sr-only). */}
            <span className="sr-only sm:not-sr-only">{label}</span>
          </button>
        ))}
      </fieldset>
    </Form>
  );
}
