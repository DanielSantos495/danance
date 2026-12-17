import { Link } from "react-router";
import type { BaseCurrency } from "@/domain/money/money";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";
import { Money } from "./money";
import { ProgressBar } from "./progress-bar";

export type PotCardData = {
  id: string;
  name: string;
  balance: string;
  goalTarget: string | null;
  progressPct: number | null;
};

/** A savings pot: its balance and, when it has one, progress toward the goal. */
export function PotCard({ pot, currency }: { pot: PotCardData; currency: BaseCurrency }) {
  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h3 className="font-medium">{pot.name}</h3>
      <Money amount={pot.balance} currency={currency} className="text-xl font-semibold" />
      {pot.goalTarget !== null && (
        <>
          <ProgressBar value={pot.progressPct ?? 0} label={es.finance.savings.goal} />
          <p className="text-xs text-muted-foreground">
            {es.finance.savings.progress(pot.progressPct ?? 0)} ·{" "}
            {formatMoney(pot.goalTarget, currency)}
          </p>
        </>
      )}
      <Link
        to="/ahorros"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        {es.dashboard.withdraw}
      </Link>
    </article>
  );
}
