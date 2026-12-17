import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { nextPeriod, type Period, previousPeriod } from "@/domain/time/calendar";
import { Button } from "~/components/ui/button";
import { es } from "~/i18n/es";

/** "diciembre de 2026" for a `YYYY-MM` period (UTC so the host timezone can't shift it). */
export function periodLabel(period: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${period}-01T00:00:00Z`));
}

/** Just the month's name, lowercase as Spanish writes it mid-sentence: "noviembre". */
export function monthName(period: string): string {
  return new Intl.DateTimeFormat("es-CO", { month: "long", timeZone: "UTC" }).format(
    new Date(`${period}-01T00:00:00Z`),
  );
}

/**
 * Previous / next month links. They are plain links with `?mes=`, so the month lives in the
 * URL: it survives a reload, can be shared, and the back button works.
 */
export function MonthPicker({
  period,
  current,
  extraParams = {},
}: {
  period: Period;
  current: Period;
  extraParams?: Record<string, string>;
}) {
  const href = (p: Period) => `?${new URLSearchParams({ ...extraParams, mes: p })}`;
  const next = nextPeriod(period);
  return (
    <nav aria-label={es.finance.month} className="flex items-center gap-2">
      <Button asChild variant="outline" size="icon-sm">
        <Link to={href(previousPeriod(period))} aria-label={es.finance.previousMonth}>
          <ChevronLeft aria-hidden="true" />
        </Link>
      </Button>
      <span className="min-w-36 text-center text-sm font-medium first-letter:uppercase">
        {periodLabel(period)}
      </span>
      {/* No future months: nothing can be dated after today. */}
      {next <= current ? (
        <Button asChild variant="outline" size="icon-sm">
          <Link to={href(next)} aria-label={es.finance.nextMonth}>
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <span className="size-7" />
      )}
    </nav>
  );
}
