import type { BaseCurrency } from "@/domain/money/money";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";
import { cn } from "~/lib/utils";
import { Money } from "./money";
import { ProgressBar } from "./progress-bar";

export type BudgetCardData = {
  name: string;
  available: string;
  assigned: string;
  spent: string;
  /** Spent over assigned, as an integer; null when nothing was assigned this month. */
  spentPct: number | null;
  /** The part of `available` carried from earlier months ("0" when none). */
  leftover: string;
  /** The month the leftover comes from, as a name: "noviembre". */
  leftoverMonth: string;
};

/** A spending budget (or Sin asignar): what is left, and how much of the month's money went. */
export function BudgetCard({
  budget,
  currency,
}: {
  budget: BudgetCardData;
  currency: BaseCurrency;
}) {
  const over = budget.available.startsWith("-");
  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h3 className="font-medium">{budget.name}</h3>
      <div className="flex flex-col">
        <span className="text-xs text-muted-foreground">{es.dashboard.available}</span>
        <Money
          amount={budget.available}
          currency={currency}
          className={cn("text-xl font-semibold", over && "text-destructive")}
        />
        {/* Overspending is said in words too, never by color alone. */}
        {over && (
          <span className="text-sm font-medium text-destructive">
            {es.dashboard.overBy(formatMoney(budget.available.slice(1), currency))}
          </span>
        )}
      </div>
      {budget.leftover !== "0" && (
        <p className="text-xs font-medium text-primary">
          {es.dashboard.leftover.tag(formatMoney(budget.leftover, currency), budget.leftoverMonth)}
        </p>
      )}
      <ProgressBar
        value={budget.spentPct ?? 0}
        tone={over ? "danger" : "default"}
        label={es.dashboard.spentOfAssigned(
          formatMoney(budget.spent, currency),
          formatMoney(budget.assigned, currency),
        )}
      />
      <p className="text-xs text-muted-foreground">
        {es.dashboard.spentOfAssigned(
          formatMoney(budget.spent, currency),
          formatMoney(budget.assigned, currency),
        )}
      </p>
    </article>
  );
}
