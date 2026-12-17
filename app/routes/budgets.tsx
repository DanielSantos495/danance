import { useState } from "react";
import { data, Form, useNavigation } from "react-router";
import { z } from "zod";
import { getContainer } from "@/composition/container";
import { BUDGET_KINDS } from "@/domain/finance/budgets";
import { FormAlert } from "~/components/finance/form-alert";
import { Money } from "~/components/finance/money";
import { Field, Section, selectClass } from "~/components/form-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import { type FinanceActionResult, formFailure, runFinanceIntent } from "~/lib/finance.server";
import { formatPercent } from "~/lib/format-percent";
import { parseBudgetForm, parsePercentageInput } from "~/lib/forms/budget-form";
import { requireUser } from "~/lib/session.server";
import type { Route } from "./+types/budgets";

export const meta = () => [{ title: es.meta.budgets }];

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { budgets, settings } = getContainer();
  const [{ budgets: list, unassignedPct }, current] = await Promise.all([
    budgets.list(user.id),
    settings.getSettings(user.id),
  ]);
  return {
    currency: current.baseCurrency,
    unassignedPct: unassignedPct.toFixed(2),
    // Decimals become strings at the edge: they can't be serialized, and strings stay exact.
    budgets: list.map((b) => ({
      id: b.id,
      name: b.name,
      kind: b.kind,
      role: b.role,
      status: b.status,
      percentage: b.percentage.toFixed(2),
      available: b.available.toFixed(),
    })),
  };
}

const intentSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("create") }),
  z.object({ intent: z.literal("update"), id: z.uuid() }),
  z.object({ intent: z.literal("archive"), id: z.uuid() }),
  z.object({ intent: z.literal("unarchive"), id: z.uuid() }),
]);

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const form = await request.formData();
  const parsed = intentSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw data("Invalid request", { status: 400 });
  const { budgets } = getContainer();
  const intent = parsed.data;

  if (intent.intent === "archive") {
    return runFinanceIntent("archive", () => budgets.archive(user.id, intent.id), intent.id);
  }
  if (intent.intent === "unarchive") {
    return runFinanceIntent("unarchive", () => budgets.unarchive(user.id, intent.id), intent.id);
  }
  const target = intent.intent === "update" ? intent.id : undefined;
  const draft = parseBudgetForm(form);
  if (!draft.ok) return formFailure(intent.intent, draft.errors, target);
  return runFinanceIntent(
    intent.intent,
    () =>
      intent.intent === "update"
        ? budgets.update(user.id, intent.id, draft.value)
        : budgets.create(user.id, draft.value),
    target,
  );
}

type BudgetView = Route.ComponentProps["loaderData"]["budgets"][number];

/** The create and edit forms share these fields; `prefix` keeps element ids unique. */
function BudgetFields({
  prefix,
  budget,
  errors,
  onPercentageChange,
}: {
  prefix: string;
  budget?: BudgetView;
  errors: Record<string, string>;
  onPercentageChange?: (value: string) => void;
}) {
  const id = (name: string) => `${prefix}-${name}`;
  const noteFor = (name: string) => (errors[name] ? `${id(name)}-note` : undefined);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field id={id("name")} label={es.fields.name} error={errors.name}>
        <Input
          id={id("name")}
          name="name"
          required
          maxLength={40}
          defaultValue={budget?.name}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={noteFor("name")}
        />
      </Field>
      <Field id={id("kind")} label={es.finance.budgets.kind} error={errors.kind}>
        <select
          id={id("kind")}
          name="kind"
          defaultValue={budget?.kind ?? "spending"}
          className={selectClass}
          aria-describedby={noteFor("kind")}
        >
          {BUDGET_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {es.finance.kinds[kind]}
            </option>
          ))}
        </select>
      </Field>
      <Field id={id("percentage")} label={es.finance.budgets.percentage} error={errors.percentage}>
        <Input
          id={id("percentage")}
          name="percentage"
          inputMode="decimal"
          required
          defaultValue={budget ? formatPercent(budget.percentage) : ""}
          onChange={(event) => onPercentageChange?.(event.currentTarget.value)}
          aria-invalid={errors.percentage ? true : undefined}
          aria-describedby={noteFor("percentage")}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input
          type="checkbox"
          name="investment"
          defaultChecked={budget?.role === "investment"}
          className="size-4 accent-primary"
        />
        {es.finance.budgets.investment}
      </label>
      {errors.role && <p className="text-sm text-destructive sm:col-span-3">{errors.role}</p>}
    </div>
  );
}

export default function Budgets({ loaderData, actionData }: Route.ComponentProps) {
  const { budgets, currency, unassignedPct } = loaderData;
  const result = actionData as FinanceActionResult | undefined;
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const errorsFor = (intent: string, target?: string) =>
    result && !result.ok && result.intent === intent && result.target === target
      ? (result.errors ?? {})
      : {};
  const active = budgets.filter((b) => b.status === "active");
  const archived = budgets.filter((b) => b.status === "archived");

  // Live preview of "Sin asignar" while typing the new budget's percentage (client only;
  // without JavaScript the server value still shows).
  const [typedPct, setTypedPct] = useState("");
  const typed = parsePercentageInput(typedPct);
  const preview = typed === "invalid" ? null : Number(unassignedPct) - typed.toNumber();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          {es.finance.budgets.title}
        </h1>
        <p className="text-sm text-muted-foreground">{es.finance.budgets.description}</p>
      </header>

      <p className="rounded-lg border bg-card px-4 py-3 text-sm font-medium" aria-live="polite">
        {es.finance.budgets.unassignedLine(formatPercent(unassignedPct))}
      </p>

      <Section id="active-budgets" title={es.finance.budgets.activeTitle}>
        {active.length === 0 && (
          <p className="text-sm text-muted-foreground">{es.finance.budgets.none}</p>
        )}
        <ul className="flex flex-col divide-y">
          {active.map((budget) => {
            const editErrors = errorsFor("update", budget.id);
            const archiveErrors = errorsFor("archive", budget.id);
            const negative = budget.available.startsWith("-");
            return (
              <li key={budget.id} className="flex flex-col gap-3 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="font-medium">{budget.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {es.finance.kinds[budget.kind]} · {formatPercent(budget.percentage)}%
                    </span>
                  </div>
                  <div className="text-right text-sm">
                    <span className="text-muted-foreground">{es.finance.budgets.available} </span>
                    <Money
                      amount={budget.available}
                      currency={currency}
                      className={negative ? "font-medium text-destructive" : "font-medium"}
                    />
                  </div>
                </div>
                <FormAlert message={editErrors.form ?? archiveErrors.form} />
                <details open={Object.keys(editErrors).length > 0}>
                  <summary className="cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:underline">
                    {es.finance.budgets.edit}
                  </summary>
                  <Form method="post" className="mt-3 flex flex-col gap-3">
                    <input type="hidden" name="intent" value="update" />
                    <input type="hidden" name="id" value={budget.id} />
                    <BudgetFields
                      prefix={`edit-${budget.id}`}
                      budget={budget}
                      errors={editErrors}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" disabled={busy}>
                        {es.finance.budgets.save}
                      </Button>
                    </div>
                  </Form>
                  <Form method="post" className="mt-2">
                    <input type="hidden" name="intent" value="archive" />
                    <input type="hidden" name="id" value={budget.id} />
                    <Button type="submit" variant="outline" size="sm" disabled={busy}>
                      {es.finance.budgets.archive}
                    </Button>
                  </Form>
                </details>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="new-budget" title={es.finance.budgets.newTitle}>
        <Form method="post" className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="create" />
          <FormAlert message={errorsFor("create").form} />
          <BudgetFields
            prefix="new"
            errors={errorsFor("create")}
            onPercentageChange={setTypedPct}
          />
          {preview !== null && typedPct.trim() !== "" && (
            <p className="text-sm text-muted-foreground">
              {es.finance.budgets.unassignedLine(formatPercent(preview.toFixed(2)))}
            </p>
          )}
          <div>
            <Button type="submit" disabled={busy}>
              {es.finance.budgets.create}
            </Button>
          </div>
        </Form>
      </Section>

      {archived.length > 0 && (
        <Section id="archived-budgets" title={es.finance.budgets.archivedTitle}>
          <ul className="flex flex-col divide-y">
            {archived.map((budget) => (
              <li key={budget.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{budget.name}</span>
                  <Form method="post">
                    <input type="hidden" name="intent" value="unarchive" />
                    <input type="hidden" name="id" value={budget.id} />
                    <Button type="submit" variant="outline" size="sm" disabled={busy}>
                      {es.finance.budgets.unarchive}
                    </Button>
                  </Form>
                </div>
                <FormAlert message={Object.values(errorsFor("unarchive", budget.id))[0]} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
