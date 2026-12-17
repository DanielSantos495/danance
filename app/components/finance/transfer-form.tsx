import { Form } from "react-router";
import type { BaseCurrency } from "@/domain/money/money";
import { Field, selectClass } from "~/components/form-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";
import { type FormErrors, formLevelError, UNASSIGNED_VALUE } from "~/lib/forms/finance-fields";
import { FormAlert } from "./form-alert";

type BudgetOption = { id: string; name: string; kind: "spending" | "savings"; available: string };

const T = es.finance.transfers;
const FIELDS = ["fromBudgetId", "toBudgetId", "amount", "occurredOn", "note"] as const;

/**
 * "Mover dinero": a transfer between two budgets. Sources are spending budgets and Sin
 * asignar (pots give money back through a withdrawal); any active budget can receive.
 */
export function TransferForm({
  budgets,
  unassignedAvailable,
  currency,
  today,
  errors,
  busy,
}: {
  budgets: BudgetOption[];
  unassignedAvailable: string;
  currency: BaseCurrency;
  today: string;
  errors: FormErrors;
  busy: boolean;
}) {
  // Each option shows its balance, so the user sees how much each source can give.
  const label = (name: string, available: string) =>
    T.withBalance(name, formatMoney(available, currency));
  const unassigned = (
    <option value={UNASSIGNED_VALUE}>{label(es.finance.unassigned, unassignedAvailable)}</option>
  );
  return (
    <Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="transfer" />
      <FormAlert message={formLevelError(errors, FIELDS)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="transfer-from" label={T.from} error={errors.fromBudgetId}>
          <select id="transfer-from" name="fromBudgetId" className={selectClass} required>
            {budgets
              .filter((b) => b.kind === "spending")
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {label(b.name, b.available)}
                </option>
              ))}
            {unassigned}
          </select>
        </Field>
        <Field id="transfer-to" label={T.to} error={errors.toBudgetId}>
          <select
            id="transfer-to"
            name="toBudgetId"
            className={selectClass}
            required
            defaultValue={UNASSIGNED_VALUE}
          >
            {budgets.map((b) => (
              <option key={b.id} value={b.id}>
                {label(b.name, b.available)}
              </option>
            ))}
            {unassigned}
          </select>
        </Field>
        <Field id="transfer-amount" label={es.finance.amount} error={errors.amount}>
          <Input
            id="transfer-amount"
            name="amount"
            inputMode="decimal"
            required
            aria-invalid={errors.amount ? true : undefined}
          />
        </Field>
        <Field id="transfer-date" label={es.finance.date} error={errors.occurredOn}>
          <Input
            id="transfer-date"
            name="occurredOn"
            type="date"
            max={today}
            defaultValue={today}
            required
          />
        </Field>
        <Field id="transfer-note" label={es.finance.note} error={errors.note}>
          <Input id="transfer-note" name="note" maxLength={200} />
        </Field>
      </div>
      <div>
        <Button type="submit" disabled={busy}>
          {T.submit}
        </Button>
      </div>
    </Form>
  );
}
