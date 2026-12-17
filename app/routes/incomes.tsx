import { useState } from "react";
import { data, Form, Link, useNavigation } from "react-router";
import { z } from "zod";
import { getContainer } from "@/composition/container";
import { DISTRIBUTION_MODES, type DistributionMode } from "@/domain/finance/income";
import { type Period, parsePeriod, periodOf } from "@/domain/time/calendar";
import { FormAlert } from "~/components/finance/form-alert";
import { Money } from "~/components/finance/money";
import { MonthPicker, periodLabel } from "~/components/finance/month-picker";
import { VoidForm } from "~/components/finance/void-form";
import { Field, Section, selectClass } from "~/components/form-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import { formatAmountForInput } from "~/lib/amount-input";
import {
  type FinanceActionResult,
  financeContext,
  formFailure,
  runFinanceIntent,
} from "~/lib/finance.server";
import { formatMoney } from "~/lib/format-money";
import { formLevelError, isoDate, requiredAmount } from "~/lib/forms/finance-fields";
import { parseIncomeForm } from "~/lib/forms/income-form";
import { requireUser } from "~/lib/session.server";
import { useResetKey } from "~/lib/use-reset-key";
import type { Route } from "./+types/incomes";

export const meta = () => [{ title: es.meta.incomes }];

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const { incomes, budgets } = getContainer();
  const ctx = await financeContext(user.id);
  const current = periodOf(ctx.today);
  // An invalid or future ?mes= falls back to the current month instead of erroring.
  const asked = parsePeriod(url.searchParams.get("mes") ?? "");
  const period: Period = asked && asked <= current ? asked : current;
  const [month, totals, { budgets: all }] = await Promise.all([
    incomes.listMonth(user.id, period),
    incomes.monthlyTotals(user.id),
    budgets.list(user.id),
  ]);
  const names = new Map(all.map((b) => [b.id, b.name]));
  const list = month.incomes.map((income) => ({
    id: income.id,
    amount: income.amount.toFixed(),
    // The same value as the user would type it ("1.000.001"), for the correct form.
    amountInput: formatAmountForInput(income.amount),
    receivedOn: income.receivedOn,
    note: income.note,
    source: income.source,
    mode: income.distributionMode,
    targetBudgetId: income.targetBudgetId,
    voided: income.voidedAt !== null,
    voidReason: income.voidReason,
    allocations: income.allocations.map((a) => ({
      name: a.budgetId === null ? es.finance.unassigned : (names.get(a.budgetId) ?? ""),
      amount: a.amount.toFixed(),
    })),
  }));
  // ?corregir=<id> prefills the form from one of this month's live incomes.
  const correcting = list.find((i) => i.id === url.searchParams.get("corregir") && !i.voided);
  return {
    ...ctx,
    period,
    current,
    incomes: list,
    total: month.total.toFixed(),
    totals: totals.map((t) => ({ period: t.period, total: t.total.toFixed() })),
    budgets: all.filter((b) => b.status === "active").map((b) => ({ id: b.id, name: b.name })),
    correcting: correcting ?? null,
  };
}

const intentSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("register") }),
  z.object({ intent: z.literal("correct"), id: z.uuid() }),
  z.object({ intent: z.literal("void"), id: z.uuid(), reason: z.string().optional() }),
  // Posted by the dashboard's fixed-income card.
  z.object({
    intent: z.literal("confirm-fixed"),
    period: z.string().regex(/^\d{4}-\d{2}$/),
    amount: requiredAmount,
    receivedOn: isoDate,
  }),
  z.object({ intent: z.literal("skip-fixed"), period: z.string().regex(/^\d{4}-\d{2}$/) }),
]);

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const url = new URL(request.url);
  const parsed = intentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const intent = form.get("intent");
    // A bad amount on the dashboard card is a user typo, not a malformed request.
    if (intent === "confirm-fixed") {
      return formFailure("confirm-fixed", { form: es.finance.form.invalidAmount });
    }
    throw data("Invalid request", { status: 400 });
  }
  const { incomes, fixedIncome } = getContainer();
  const intent = parsed.data;
  // After a write, go back to the same month without the ?corregir= prefill.
  const back = `/ingresos${url.searchParams.get("mes") ? `?mes=${url.searchParams.get("mes")}` : ""}`;

  switch (intent.intent) {
    case "void":
      return runFinanceIntent(
        "void",
        () => incomes.void(user.id, intent.id, intent.reason ?? null),
        intent.id,
      );
    case "confirm-fixed":
      return runFinanceIntent(
        "confirm-fixed",
        () =>
          fixedIncome.confirm(user.id, {
            period: intent.period as Period,
            amount: intent.amount,
            receivedOn: intent.receivedOn,
          }),
        undefined,
        "/",
      );
    case "skip-fixed":
      return runFinanceIntent(
        "skip-fixed",
        () => fixedIncome.skip(user.id, intent.period as Period),
        undefined,
        "/",
      );
    default: {
      const input = parseIncomeForm(form);
      if (!input.ok) return formFailure(intent.intent, input.errors);
      return runFinanceIntent(
        intent.intent,
        () =>
          intent.intent === "correct"
            ? incomes.correct(user.id, intent.id, input.value)
            : incomes.register(user.id, input.value),
        undefined,
        back,
      );
    }
  }
}

type IncomeView = Route.ComponentProps["loaderData"]["incomes"][number];

function IncomeForm({
  today,
  budgets,
  correcting,
  errors,
  busy,
  period,
}: {
  today: string;
  budgets: { id: string; name: string }[];
  correcting: IncomeView | null;
  errors: Record<string, string>;
  busy: boolean;
  period: string;
}) {
  const [mode, setMode] = useState<DistributionMode>(correcting?.mode ?? "all");
  const invalid = (name: string) => (errors[name] ? true : undefined);
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value={correcting ? "correct" : "register"} />
      {correcting && <input type="hidden" name="id" value={correcting.id} />}
      <FormAlert
        message={formLevelError(errors, ["amount", "receivedOn", "mode", "targetBudgetId", "note"])}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="income-amount" label={es.finance.amount} error={errors.amount}>
          <Input
            id="income-amount"
            name="amount"
            inputMode="decimal"
            required
            defaultValue={correcting ? correcting.amountInput : ""}
            aria-invalid={invalid("amount")}
          />
        </Field>
        <Field id="income-date" label={es.finance.date} error={errors.receivedOn}>
          <Input
            id="income-date"
            name="receivedOn"
            type="date"
            max={today}
            required
            defaultValue={correcting?.receivedOn ?? today}
            aria-invalid={invalid("receivedOn")}
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{es.finance.incomes.mode}</legend>
        <div className="flex flex-wrap gap-4">
          {DISTRIBUTION_MODES.map((m) => (
            <label key={m} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="size-4 accent-primary"
              />
              {es.finance.incomes.modes[m]}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Without JavaScript the select always shows; the server ignores it unless the mode
          is "single". With JavaScript it appears only for that mode. */}
      <div className={mode === "single" ? "" : "hidden"}>
        <Field id="income-target" label={es.finance.incomes.target} error={errors.targetBudgetId}>
          <select
            id="income-target"
            name="targetBudgetId"
            defaultValue={correcting?.targetBudgetId ?? ""}
            className={selectClass}
            aria-invalid={invalid("targetBudgetId")}
          >
            <option value="">—</option>
            {budgets.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="income-note" label={es.finance.note} error={errors.note}>
        <Input id="income-note" name="note" maxLength={200} defaultValue={correcting?.note ?? ""} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {correcting ? es.finance.correct : es.finance.incomes.register}
        </Button>
        {correcting && (
          <Button asChild variant="outline">
            <Link to={`?mes=${period}`}>{es.finance.cancel}</Link>
          </Button>
        )}
      </div>
    </Form>
  );
}

export default function Incomes({ loaderData, actionData }: Route.ComponentProps) {
  const { incomes, total, totals, budgets, currency, today, period, current, correcting } =
    loaderData;
  const result = actionData as FinanceActionResult | undefined;
  const busy = useNavigation().state !== "idle";
  const resetKey = useResetKey();
  const formErrors =
    result &&
    !result.ok &&
    ["register", "correct", "confirm-fixed", "skip-fixed"].includes(result.intent)
      ? (result.errors ?? {})
      : {};
  const voidErrors = (id: string) =>
    result && !result.ok && result.intent === "void" && result.target === id
      ? (result.errors ?? {})
      : {};

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.finance.incomes.title}
        </h1>
        <p className="text-sm text-muted-foreground">{es.finance.incomes.description}</p>
      </header>

      <Section
        id="income-form"
        title={correcting ? es.finance.incomes.correctTitle : es.finance.incomes.register}
      >
        {/* `key` remounts the form (inputs and the mode state) when switching between new
            and correct, and after each successful save. */}
        <IncomeForm
          key={correcting?.id ?? `new-${resetKey}`}
          today={today}
          budgets={budgets}
          correcting={correcting}
          errors={formErrors}
          busy={busy}
          period={period}
        />
      </Section>

      <Section id="income-month" title={periodLabel(period)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MonthPicker period={period} current={current} />
          <p className="text-sm font-medium">
            {es.finance.incomes.monthTotal(formatMoney(total, currency))}
          </p>
        </div>
        {incomes.length === 0 && (
          <p className="text-sm text-muted-foreground">{es.finance.empty}</p>
        )}
        <ul className="flex flex-col divide-y">
          {incomes.map((income) => (
            <li key={income.id} className="flex flex-col gap-1 py-3">
              <div
                className={
                  income.voided
                    ? "flex justify-between gap-2 text-muted-foreground line-through"
                    : "flex justify-between gap-2"
                }
              >
                <span className="text-sm">
                  {income.receivedOn} · {es.finance.incomes.sources[income.source]}
                  {income.note ? ` · ${income.note}` : ""}
                </span>
                <Money amount={income.amount} currency={currency} className="font-medium" />
              </div>
              <p className="text-xs text-muted-foreground">
                {income.allocations
                  .map((a) => `${a.name} ${formatMoney(a.amount, currency)}`)
                  .join(" · ")}
              </p>
              {income.voided ? (
                <span className="text-xs text-muted-foreground">
                  {income.voidReason
                    ? es.finance.voidedWithReason(income.voidReason)
                    : es.finance.voided}
                </span>
              ) : (
                <div className="flex flex-wrap items-start gap-4">
                  <Link
                    to={`?mes=${period}&corregir=${income.id}`}
                    className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {es.finance.correct}
                  </Link>
                  <VoidForm intent="void" idName="id" id={income.id} />
                </div>
              )}
              <FormAlert message={Object.values(voidErrors(income.id))[0]} />
            </li>
          ))}
        </ul>
      </Section>

      {totals.length > 0 && (
        <Section id="income-year" title={es.finance.incomes.yearTitle}>
          <ul className="flex flex-col gap-1 text-sm">
            {totals.map((t) => (
              <li key={t.period} className="flex justify-between">
                <span className="capitalize">{periodLabel(t.period)}</span>
                <Money amount={t.total} currency={currency} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
