import { data, Form, Link, useNavigation } from "react-router";
import { z } from "zod";
import { getContainer } from "@/composition/container";
import { type Period, parsePeriod, periodOf } from "@/domain/time/calendar";
import { FormAlert } from "~/components/finance/form-alert";
import { Money } from "~/components/finance/money";
import { MonthPicker, periodLabel } from "~/components/finance/month-picker";
import { UnrecordedLine } from "~/components/finance/unrecorded-line";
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
import { parseExpenseForm } from "~/lib/forms/expense-form";
import { formLevelError } from "~/lib/forms/finance-fields";
import { requireUser } from "~/lib/session.server";
import { useResetKey } from "~/lib/use-reset-key";
import type { Route } from "./+types/expenses";

export const meta = () => [{ title: es.meta.expenses }];

// The budget filter lives in the URL like the month: `?presupuesto=<id>` or
// `?presupuesto=sin-asignar` for Unassigned.
const UNASSIGNED_PARAM = "sin-asignar";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const { expenses, budgets, leftovers } = getContainer();
  const ctx = await financeContext(user.id);
  const current = periodOf(ctx.today);
  const asked = parsePeriod(url.searchParams.get("mes") ?? "");
  const period: Period = asked && asked <= current ? asked : current;
  const { budgets: all } = await budgets.list(user.id);
  const filterParam = url.searchParams.get("presupuesto") ?? "";
  // Only a known budget id (or Unassigned) filters; anything else shows every expense.
  const filter =
    filterParam === UNASSIGNED_PARAM
      ? null
      : all.some((b) => b.id === filterParam)
        ? filterParam
        : undefined;
  const [month, adjustments, average] = await Promise.all([
    expenses.listMonth(user.id, period, filter),
    leftovers.listAdjustments(user.id, period),
    leftovers.unrecordedMonthlyAverage(user.id),
  ]);
  const nameOf = (id: string | null) =>
    id === null ? es.finance.unassigned : (all.find((b) => b.id === id)?.name ?? "");
  const list = month.expenses.map((e) => ({
    id: e.id,
    // Stored negative; shown as the positive amount spent.
    amount: e.amount.neg().toFixed(),
    amountInput: formatAmountForInput(e.amount.neg()),
    spentOn: e.occurredOn,
    budgetId: e.budgetId,
    budgetName: nameOf(e.budgetId),
    note: e.note,
    voided: e.voidedAt !== null,
    voidReason: e.voidReason,
  }));
  const correcting = list.find((e) => e.id === url.searchParams.get("corregir") && !e.voided);
  return {
    ...ctx,
    period,
    current,
    filterParam: filter === undefined ? "" : filterParam,
    expenses: list,
    totals: month.totalsByBudget.map((t) => ({
      name: nameOf(t.budgetId),
      total: t.total.toFixed(),
    })),
    // Expenses come from active spending budgets or Unassigned (pots only via withdrawals).
    budgets: all
      .filter((b) => b.status === "active" && b.kind === "spending")
      .map((b) => ({ id: b.id, name: b.name })),
    correcting: correcting ?? null,
    // Unrecorded adjustments: leftovers the user admitted were spent without a record.
    unrecorded: adjustments.map((a) => ({
      id: a.id,
      amount: a.amount.neg().toFixed(),
      occurredOn: a.occurredOn,
      budgetName: nameOf(a.budgetId),
      note: a.note,
      voided: a.voidedAt !== null,
    })),
    unrecordedAverage: average?.toFixed() ?? null,
  };
}

const intentSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("record") }),
  z.object({ intent: z.literal("correct"), id: z.uuid() }),
  z.object({ intent: z.literal("void"), id: z.uuid(), reason: z.string().optional() }),
  z.object({
    intent: z.literal("void-adjustment"),
    id: z.uuid(),
    reason: z.string().optional(),
  }),
]);

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const url = new URL(request.url);
  const parsed = intentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw data("Invalid request", { status: 400 });
  const { expenses, leftovers } = getContainer();
  const intent = parsed.data;
  // Back to the same month and filter, without the ?corregir= prefill.
  const keep = new URLSearchParams();
  for (const key of ["mes", "presupuesto"]) {
    const value = url.searchParams.get(key);
    if (value) keep.set(key, value);
  }
  const back = `/gastos${keep.size > 0 ? `?${keep}` : ""}`;

  if (intent.intent === "void-adjustment") {
    return runFinanceIntent(
      "void-adjustment",
      () => leftovers.voidAdjustment(user.id, intent.id, intent.reason ?? null),
      intent.id,
    );
  }
  if (intent.intent === "void") {
    return runFinanceIntent(
      "void",
      () => expenses.void(user.id, intent.id, intent.reason ?? null),
      intent.id,
    );
  }
  const input = parseExpenseForm(form);
  if (!input.ok) return formFailure(intent.intent, input.errors);
  return runFinanceIntent(
    intent.intent,
    () =>
      intent.intent === "correct"
        ? expenses.correct(user.id, intent.id, input.value)
        : expenses.record(user.id, input.value),
    undefined,
    back,
  );
}

export default function Expenses({ loaderData, actionData }: Route.ComponentProps) {
  const {
    expenses,
    totals,
    budgets,
    currency,
    today,
    period,
    current,
    correcting,
    filterParam,
    unrecorded,
    unrecordedAverage,
  } = loaderData;
  const result = actionData as FinanceActionResult | undefined;
  const busy = useNavigation().state !== "idle";
  const resetKey = useResetKey();
  const formErrors =
    result && !result.ok && (result.intent === "record" || result.intent === "correct")
      ? (result.errors ?? {})
      : {};
  const voidErrors = (id: string, intent = "void") =>
    result && !result.ok && result.intent === intent && result.target === id
      ? (result.errors ?? {})
      : {};
  const invalid = (name: string) => (formErrors[name] ? true : undefined);
  const monthQuery = (extra: Record<string, string> = {}) =>
    `?${new URLSearchParams({ mes: period, ...(filterParam ? { presupuesto: filterParam } : {}), ...extra })}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.finance.expenses.title}
        </h1>
        <p className="text-sm text-muted-foreground">{es.finance.expenses.description}</p>
        <UnrecordedLine average={unrecordedAverage} currency={currency} />
      </header>

      <Section
        id="expense-form"
        title={correcting ? es.finance.expenses.correctTitle : es.finance.expenses.record}
      >
        {/* `key` gives a fresh form when switching between new and correct, and after a save. */}
        <Form
          method="post"
          key={correcting?.id ?? `new-${resetKey}`}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="intent" value={correcting ? "correct" : "record"} />
          {correcting && <input type="hidden" name="id" value={correcting.id} />}
          <FormAlert
            message={formLevelError(formErrors, ["amount", "spentOn", "budgetId", "note"])}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="expense-amount" label={es.finance.amount} error={formErrors.amount}>
              <Input
                id="expense-amount"
                name="amount"
                inputMode="decimal"
                required
                defaultValue={correcting?.amountInput ?? ""}
                aria-invalid={invalid("amount")}
              />
            </Field>
            <Field id="expense-date" label={es.finance.date} error={formErrors.spentOn}>
              <Input
                id="expense-date"
                name="spentOn"
                type="date"
                max={today}
                required
                defaultValue={correcting?.spentOn ?? today}
                aria-invalid={invalid("spentOn")}
              />
            </Field>
            <Field id="expense-budget" label={es.finance.budget} error={formErrors.budgetId}>
              <select
                id="expense-budget"
                name="budgetId"
                defaultValue={correcting?.budgetId ?? ""}
                className={selectClass}
                aria-invalid={invalid("budgetId")}
              >
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                <option value="">{es.finance.unassigned}</option>
              </select>
            </Field>
            <Field id="expense-note" label={es.finance.note} error={formErrors.note}>
              <Input
                id="expense-note"
                name="note"
                maxLength={200}
                defaultValue={correcting?.note ?? ""}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {correcting ? es.finance.correct : es.finance.expenses.record}
            </Button>
            {correcting && (
              <Button asChild variant="outline">
                <Link to={monthQuery()}>{es.finance.cancel}</Link>
              </Button>
            )}
          </div>
        </Form>
      </Section>

      <Section id="expense-month" title={periodLabel(period)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MonthPicker
            period={period}
            current={current}
            extraParams={filterParam ? { presupuesto: filterParam } : {}}
          />
          {/* A GET form: choosing a filter changes the URL, so it works without JavaScript. */}
          <Form method="get" className="flex items-end gap-2">
            <input type="hidden" name="mes" value={period} />
            <div className="flex flex-col gap-1">
              <label htmlFor="expense-filter" className="text-xs text-muted-foreground">
                {es.finance.expenses.filter}
              </label>
              <select
                id="expense-filter"
                name="presupuesto"
                defaultValue={filterParam}
                className={selectClass}
              >
                <option value="">{es.finance.expenses.all}</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                <option value={UNASSIGNED_PARAM}>{es.finance.unassigned}</option>
              </select>
            </div>
            <Button type="submit" variant="outline" size="sm">
              {es.finance.expenses.applyFilter}
            </Button>
          </Form>
        </div>

        {expenses.length === 0 && (
          <p className="text-sm text-muted-foreground">{es.finance.empty}</p>
        )}
        <ul className="flex flex-col divide-y">
          {expenses.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 py-3">
              <div
                className={
                  e.voided
                    ? "flex justify-between gap-2 text-muted-foreground line-through"
                    : "flex justify-between gap-2"
                }
              >
                <span className="text-sm">
                  {e.spentOn} · {e.budgetName}
                  {e.note ? ` · ${e.note}` : ""}
                </span>
                <Money amount={e.amount} currency={currency} className="font-medium" />
              </div>
              {e.voided ? (
                <span className="text-xs text-muted-foreground">
                  {e.voidReason ? es.finance.voidedWithReason(e.voidReason) : es.finance.voided}
                </span>
              ) : (
                <div className="flex flex-wrap items-start gap-4">
                  <Link
                    to={monthQuery({ corregir: e.id })}
                    className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {es.finance.correct}
                  </Link>
                  <VoidForm intent="void" idName="id" id={e.id} />
                </div>
              )}
              <FormAlert message={Object.values(voidErrors(e.id))[0]} />
            </li>
          ))}
        </ul>

        {totals.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <h3 className="text-sm font-medium">{es.finance.expenses.totals}</h3>
            <ul className="flex flex-col gap-1 text-sm">
              {totals.map((t) => (
                <li key={t.name} className="flex justify-between">
                  <span>{t.name}</span>
                  <Money amount={t.total} currency={currency} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {unrecorded.length > 0 && (
        <Section id="unrecorded" title={es.finance.expenses.unrecordedTitle}>
          <p className="text-sm text-muted-foreground">
            {es.finance.expenses.unrecordedDescription}
          </p>
          <ul className="flex flex-col divide-y text-sm">
            {unrecorded.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 py-2">
                <div
                  className={
                    a.voided
                      ? "flex justify-between gap-2 text-muted-foreground line-through"
                      : "flex justify-between gap-2"
                  }
                >
                  <span>
                    {a.occurredOn} · {a.budgetName}
                    {a.note ? ` · ${a.note}` : ""}
                  </span>
                  <Money amount={a.amount} currency={currency} />
                </div>
                <FormAlert message={voidErrors(a.id, "void-adjustment").form} />
                {a.voided ? (
                  <span className="text-xs text-muted-foreground">{es.finance.voided}</span>
                ) : (
                  <VoidForm intent="void-adjustment" idName="id" id={a.id} />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
