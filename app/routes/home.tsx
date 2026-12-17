import { LineChart } from "lucide-react";
import { Link, useOutletContext } from "react-router";
import { getContainer } from "@/composition/container";
import type { BudgetMonth } from "@/domain/finance/ledger";
import { BudgetCard, type BudgetCardData } from "~/components/finance/budget-card";
import { PendingCard, type PendingCardData } from "~/components/finance/pending-card";
import { PotCard } from "~/components/finance/pot-card";
import { Button } from "~/components/ui/button";
import { es } from "~/i18n/es";
import { formatAmountForInput } from "~/lib/amount-input";
import type { AppOutletContext } from "~/lib/app-context";
import { monthSentenceText } from "~/lib/month-sentence";
import { requireUser } from "~/lib/session.server";
import type { Route } from "./+types/home";

export const meta = () => [{ title: es.meta.home }];

/** A budget's month as strings for the wire, plus spent-over-assigned as an integer. */
function toCard(name: string, month: BudgetMonth): BudgetCardData {
  return {
    name,
    available: month.available.toFixed(),
    assigned: month.assigned.toFixed(),
    spent: month.spent.toFixed(),
    spentPct: month.assigned.gt(0)
      ? month.spent.div(month.assigned).times(100).floor().toNumber()
      : null,
  };
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const view = await getContainer().overview.get(user.id);
  // flatMap lets one card kind map to nothing: leftover cards render in their own component.
  const pending: PendingCardData[] = view.pending.flatMap((card): PendingCardData[] => {
    if (card.kind === "fixed_income") {
      return [
        {
          kind: "fixed_income",
          period: card.period,
          date: card.date,
          amountInput: formatAmountForInput(card.amount),
        },
      ];
    }
    if (card.kind === "goal_completed") {
      return [
        {
          kind: "goal_completed",
          goalId: card.goalId,
          budgetName: card.budgetName,
          target: card.target.toFixed(),
        },
      ];
    }
    return [];
  });
  return {
    currency: view.currency,
    hasBudgets: view.hasBudgets,
    sentence: monthSentenceText(view.sentence),
    pending,
    budgets: view.budgets.map((b) => ({ id: b.id, ...toCard(b.name, b) })),
    unassigned: toCard(es.finance.unassigned, view.unassigned),
    pots: view.pots.map((p) => ({
      id: p.budget.id,
      name: p.budget.name,
      balance: p.balance.toFixed(),
      goalTarget: p.goal ? p.goal.targetAmount.toFixed() : null,
      progressPct: p.progressPct,
    })),
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  // The user comes from the app layout's loader, so no second session lookup is needed.
  const { user } = useOutletContext<AppOutletContext>();
  const { currency, hasBudgets, sentence, pending, budgets, unassigned, pots } = loaderData;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.home.greeting(user.name)}
        </h1>
        <p className="text-lg text-pretty">{sentence}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/ingresos">{es.dashboard.registerIncome}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/gastos">{es.dashboard.registerExpense}</Link>
          </Button>
        </div>
      </header>

      {pending.length > 0 && (
        <section aria-labelledby="pending" className="flex flex-col gap-3">
          <h2 id="pending" className="font-heading text-lg font-medium">
            {es.dashboard.pending}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {pending.map((card) => (
              <PendingCard
                key={card.kind === "fixed_income" ? card.period : card.goalId}
                card={card}
                currency={currency}
              />
            ))}
          </div>
        </section>
      )}

      {!hasBudgets ? (
        <section className="flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
            <LineChart aria-hidden="true" className="size-6" />
          </span>
          <h2 className="font-heading text-lg font-medium">{es.dashboard.emptyTitle}</h2>
          <p className="max-w-md text-sm text-pretty text-muted-foreground">
            {es.dashboard.emptyBody}
          </p>
          <Button asChild size="lg">
            <Link to="/presupuestos">{es.dashboard.emptyCta}</Link>
          </Button>
        </section>
      ) : (
        <>
          <section aria-labelledby="budgets" className="flex flex-col gap-3">
            <h2 id="budgets" className="font-heading text-lg font-medium">
              {es.dashboard.budgetsTitle}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {budgets.map((b) => (
                <BudgetCard key={b.id} budget={b} currency={currency} />
              ))}
              {/* Sin asignar is always visible: money not yet given a job is still money. */}
              <BudgetCard budget={unassigned} currency={currency} />
            </div>
          </section>
          {pots.length > 0 && (
            <section aria-labelledby="pots" className="flex flex-col gap-3">
              <h2 id="pots" className="font-heading text-lg font-medium">
                {es.dashboard.potsTitle}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pots.map((p) => (
                  <PotCard key={p.id} pot={p} currency={currency} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
