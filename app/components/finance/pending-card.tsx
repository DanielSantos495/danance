import { Form, Link } from "react-router";
import type { BaseCurrency } from "@/domain/money/money";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";
import { periodLabel } from "./month-picker";

export type PendingCardData =
  | { kind: "fixed_income"; period: string; date: string; amountInput: string }
  | { kind: "goal_completed"; goalId: string; budgetName: string; target: string };

/** Something waiting on the user: confirm this month's fixed income, or a reached goal. */
export function PendingCard({ card, currency }: { card: PendingCardData; currency: BaseCurrency }) {
  if (card.kind === "fixed_income") {
    return (
      <article className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-accent/40 p-4">
        <h3 className="font-medium">
          {es.dashboard.fixedIncomeQuestion(periodLabel(card.period))}
        </h3>
        {/* One form, two submit buttons: the clicked button's name/value becomes the
            `intent`, so "Omitir" needs no second form. The amount and date are editable. */}
        <Form method="post" action="/ingresos" className="flex flex-col gap-3">
          <input type="hidden" name="period" value={card.period} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="fixed-amount" className="text-xs text-muted-foreground">
                {es.finance.amount}
              </label>
              <Input
                id="fixed-amount"
                name="amount"
                inputMode="decimal"
                defaultValue={card.amountInput}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fixed-date" className="text-xs text-muted-foreground">
                {es.finance.date}
              </label>
              <Input id="fixed-date" name="receivedOn" type="date" defaultValue={card.date} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="intent" value="confirm-fixed">
              {es.dashboard.confirm}
            </Button>
            <Button type="submit" name="intent" value="skip-fixed" variant="outline">
              {es.dashboard.skip}
            </Button>
          </div>
        </Form>
      </article>
    );
  }
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-accent/40 p-4">
      <h3 className="font-medium">{es.dashboard.goalCompleted(card.budgetName)}</h3>
      <p className="text-sm text-muted-foreground">{formatMoney(card.target, currency)}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link to="/ahorros">{es.dashboard.goToSavings}</Link>
        </Button>
        <Form method="post" action="/ahorros">
          <input type="hidden" name="intent" value="acknowledge-goal" />
          <input type="hidden" name="goalId" value={card.goalId} />
          <input type="hidden" name="returnTo" value="/" />
          <Button type="submit">{es.finance.savings.acknowledge}</Button>
        </Form>
      </div>
    </article>
  );
}
