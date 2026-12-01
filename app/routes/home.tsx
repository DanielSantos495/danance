import { LineChart } from "lucide-react";
import { Link, useOutletContext } from "react-router";
import { Button } from "~/components/ui/button";
import { es } from "~/i18n/es";
import type { AppOutletContext } from "~/lib/app-context";

export const meta = () => [{ title: es.meta.home }];

export default function Home() {
  // The user comes from the app layout's loader, so this page needs no loader of its own.
  const { user } = useOutletContext<AppOutletContext>();
  return (
    <div className="flex flex-col gap-8">
      <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
        {es.home.greeting(user.name)}
      </h1>
      {/* Empty state: Phase 1 replaces it with the real summary. */}
      <section className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
          <LineChart aria-hidden="true" className="size-6" />
        </span>
        <h2 className="font-heading text-lg font-medium">{es.home.emptyTitle}</h2>
        <p className="max-w-md text-sm text-pretty text-muted-foreground">{es.home.emptyBody}</p>
        <Button asChild variant="outline" size="lg">
          <Link to="/ajustes">{es.home.settingsCta}</Link>
        </Button>
      </section>
    </div>
  );
}
