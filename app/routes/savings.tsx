import { data, Form, redirect, useNavigation } from "react-router";
import { z } from "zod";
import { getContainer } from "@/composition/container";
import { FormAlert } from "~/components/finance/form-alert";
import { Money } from "~/components/finance/money";
import { ProgressBar } from "~/components/finance/progress-bar";
import { VoidForm } from "~/components/finance/void-form";
import { Field, Section, selectClass } from "~/components/form-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import {
  type FinanceActionResult,
  financeContext,
  formFailure,
  runFinanceIntent,
} from "~/lib/finance.server";
import { formatPercent } from "~/lib/format-percent";
import { parseGoalForm } from "~/lib/forms/goal-form";
import { parseWithdrawalForm } from "~/lib/forms/withdrawal-form";
import { requireUser } from "~/lib/session.server";
import { useResetKey } from "~/lib/use-reset-key";
import type { Route } from "./+types/savings";

export const meta = () => [{ title: es.meta.savings }];

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { savings, budgets } = getContainer();
  const [{ pots }, { budgets: all }, ctx] = await Promise.all([
    savings.list(user.id),
    budgets.list(user.id),
    financeContext(user.id),
  ]);
  const dateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium" });
  return {
    ...ctx,
    pots: pots.map((pot) => ({
      id: pot.budget.id,
      name: pot.budget.name,
      percentage: pot.budget.percentage.toFixed(2),
      balance: pot.balance.toFixed(),
      progressPct: pot.progressPct,
      goal: pot.activeGoal
        ? { id: pot.activeGoal.id, target: pot.activeGoal.targetAmount.toFixed() }
        : null,
      completedGoals: pot.completedGoals.map((g) => ({
        id: g.id,
        target: g.targetAmount.toFixed(),
        completedOn: g.completedAt ? dateFormat.format(g.completedAt) : "",
      })),
      withdrawals: pot.withdrawals.map((w) => ({
        id: w.id,
        amount: w.amount.neg().toFixed(),
        occurredOn: w.occurredOn,
        note: w.note,
        voided: w.voidedAt !== null,
        voidReason: w.voidReason,
      })),
    })),
    destinations: all.filter((b) => b.status === "active").map((b) => ({ id: b.id, name: b.name })),
  };
}

const intentSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("create-goal"), budgetId: z.uuid() }),
  z.object({
    intent: z.literal("acknowledge-goal"),
    goalId: z.uuid(),
    // The dashboard's "Entendido" button posts here and wants to land back on "/".
    returnTo: z.literal("/").optional(),
  }),
  z.object({ intent: z.literal("withdraw"), budgetId: z.uuid() }),
  z.object({
    intent: z.literal("void-withdrawal"),
    entryId: z.uuid(),
    reason: z.string().optional(),
  }),
]);

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const parsed = intentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw data("Invalid request", { status: 400 });
  const { savings } = getContainer();
  const intent = parsed.data;

  switch (intent.intent) {
    case "create-goal": {
      const goal = parseGoalForm(form);
      if (!goal.ok) return formFailure(intent.intent, goal.errors, intent.budgetId);
      return runFinanceIntent(
        intent.intent,
        () => savings.createGoal(user.id, goal.value),
        intent.budgetId,
      );
    }
    case "acknowledge-goal": {
      const result = await runFinanceIntent(intent.intent, () =>
        savings.acknowledgeGoal(user.id, intent.goalId),
      );
      return intent.returnTo ? redirect(intent.returnTo) : result;
    }
    case "withdraw": {
      const input = parseWithdrawalForm(form);
      if (!input.ok) return formFailure(intent.intent, input.errors, intent.budgetId);
      // Post/Redirect/Get: a reload after withdrawing can't re-post the same withdrawal.
      return runFinanceIntent(
        intent.intent,
        () => savings.withdraw(user.id, input.value),
        intent.budgetId,
        "/ahorros",
      );
    }
    case "void-withdrawal":
      return runFinanceIntent(intent.intent, () =>
        savings.voidWithdrawal(user.id, intent.entryId, intent.reason ?? null),
      );
  }
}

export default function Savings({ loaderData, actionData }: Route.ComponentProps) {
  const { pots, destinations, currency, today } = loaderData;
  const result = actionData as FinanceActionResult | undefined;
  const busy = useNavigation().state !== "idle";
  // Grows after each successful withdrawal (a redirect): re-keys the forms so they empty.
  const resetKey = useResetKey();
  const errorsFor = (intent: string, target?: string) =>
    result && !result.ok && result.intent === intent && result.target === target
      ? (result.errors ?? {})
      : {};

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.finance.savings.title}
        </h1>
        <p className="text-sm text-muted-foreground">{es.finance.savings.description}</p>
      </header>

      <FormAlert
        message={errorsFor("void-withdrawal").form ?? errorsFor("void-withdrawal").withdrawal}
      />

      {pots.length === 0 && (
        <p className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
          {es.finance.savings.none}
        </p>
      )}

      {pots.map((pot) => {
        const goalErrors = errorsFor("create-goal", pot.id);
        const withdrawErrors = errorsFor("withdraw", pot.id);
        const id = (name: string) => `${pot.id}-${name}`;
        return (
          <Section key={pot.id} id={`pot-${pot.id}`} title={pot.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm text-muted-foreground">{es.finance.savings.balance}</span>
              <Money amount={pot.balance} currency={currency} className="text-xl font-semibold" />
            </div>

            {pot.goal ? (
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span>
                    {es.finance.savings.goal}:{" "}
                    <Money amount={pot.goal.target} currency={currency} />
                  </span>
                  <span className="text-muted-foreground">
                    {es.finance.savings.progress(pot.progressPct ?? 0)}
                  </span>
                </div>
                <ProgressBar value={pot.progressPct ?? 0} label={es.finance.savings.goal} />
              </div>
            ) : (
              <details open={Object.keys(goalErrors).length > 0}>
                <summary className="cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:underline">
                  {es.finance.savings.noGoal} {es.finance.savings.createGoal}
                </summary>
                <Form method="post" className="mt-3 flex flex-col gap-3">
                  <input type="hidden" name="intent" value="create-goal" />
                  <input type="hidden" name="budgetId" value={pot.id} />
                  <FormAlert message={goalErrors.form ?? goalErrors.budgetId} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      id={id("target")}
                      label={es.finance.savings.target}
                      error={goalErrors.target}
                    >
                      <Input
                        id={id("target")}
                        name="target"
                        inputMode="decimal"
                        required
                        aria-invalid={goalErrors.target ? true : undefined}
                      />
                    </Field>
                    <Field
                      id={id("goal-pct")}
                      label={es.finance.savings.goalPercentage}
                      error={goalErrors.percentage}
                    >
                      <Input
                        id={id("goal-pct")}
                        name="percentage"
                        inputMode="decimal"
                        required
                        defaultValue={formatPercent(pot.percentage)}
                        aria-invalid={goalErrors.percentage ? true : undefined}
                      />
                    </Field>
                  </div>
                  <div>
                    <Button type="submit" size="sm" disabled={busy}>
                      {es.finance.savings.createGoal}
                    </Button>
                  </div>
                </Form>
              </details>
            )}

            <details open={Object.keys(withdrawErrors).length > 0}>
              <summary className="cursor-pointer text-sm font-medium underline-offset-4 hover:underline">
                {es.finance.savings.withdrawTitle}
              </summary>
              <Form method="post" key={resetKey} className="mt-3 flex flex-col gap-3">
                <input type="hidden" name="intent" value="withdraw" />
                <input type="hidden" name="budgetId" value={pot.id} />
                <FormAlert message={withdrawErrors.form ?? withdrawErrors.budgetId} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id={id("amount")} label={es.finance.amount} error={withdrawErrors.amount}>
                    <Input
                      id={id("amount")}
                      name="amount"
                      inputMode="decimal"
                      required
                      aria-invalid={withdrawErrors.amount ? true : undefined}
                    />
                  </Field>
                  <Field id={id("date")} label={es.finance.date} error={withdrawErrors.occurredOn}>
                    <Input
                      id={id("date")}
                      name="occurredOn"
                      type="date"
                      max={today}
                      defaultValue={today}
                      required
                    />
                  </Field>
                  <Field
                    id={id("destination")}
                    label={es.finance.savings.destination}
                    error={withdrawErrors.destinationBudgetId}
                  >
                    <select
                      id={id("destination")}
                      name="destinationBudgetId"
                      className={selectClass}
                    >
                      <option value="">{es.finance.savings.noDestination}</option>
                      {destinations
                        .filter((d) => d.id !== pot.id)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field id={id("note")} label={es.finance.note} error={withdrawErrors.note}>
                    <Input id={id("note")} name="note" maxLength={200} />
                  </Field>
                </div>
                <div>
                  <Button type="submit" size="sm" disabled={busy}>
                    {es.finance.savings.withdraw}
                  </Button>
                </div>
              </Form>
            </details>

            {pot.withdrawals.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{es.finance.savings.withdrawals}</h3>
                <ul className="flex flex-col divide-y text-sm">
                  {pot.withdrawals.map((w) => (
                    <li key={w.id} className="flex flex-col gap-1 py-2">
                      <div
                        className={
                          w.voided
                            ? "flex justify-between text-muted-foreground line-through"
                            : "flex justify-between"
                        }
                      >
                        <span>
                          {w.occurredOn}
                          {w.note ? ` · ${w.note}` : ""}
                        </span>
                        <Money amount={w.amount} currency={currency} />
                      </div>
                      {w.voided ? (
                        <span className="text-xs text-muted-foreground">
                          {w.voidReason
                            ? es.finance.voidedWithReason(w.voidReason)
                            : es.finance.voided}
                        </span>
                      ) : (
                        <VoidForm intent="void-withdrawal" idName="entryId" id={w.id} />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {pot.completedGoals.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{es.finance.savings.history}</h3>
                <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                  {pot.completedGoals.map((g) => (
                    <li key={g.id}>
                      <Money amount={g.target} currency={currency} /> ·{" "}
                      {es.finance.savings.completedOn(g.completedOn)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>
        );
      })}
    </div>
  );
}
