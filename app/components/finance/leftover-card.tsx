import { Form } from "react-router";
import type { BaseCurrency } from "@/domain/money/money";
import { Field, selectClass } from "~/components/form-layout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { es } from "~/i18n/es";
import { formatMoney } from "~/lib/format-money";
import { type FormErrors, formLevelError, UNASSIGNED_VALUE } from "~/lib/forms/finance-fields";
import { FormAlert } from "./form-alert";

export type LeftoverCardData = {
  itemId: string;
  /** null = Sin asignar. */
  budgetId: string | null;
  budgetName: string;
  amount: string;
  available: string;
  /** Prefilled amount: the leftover, or less if part of it was already spent. */
  amountInput: string;
  defaultTargetId: string | null;
};

export type MoveTargetData = { id: string | null; name: string };

const L = es.dashboard.leftover;
const selectValue = (id: string | null) => id ?? UNASSIGNED_VALUE;

/**
 * "Te sobraron X en Y. ¿Qué hacemos?": move it, keep it, admit it was spent, or decide
 * later. Every button posts to the dashboard's own action, so it all works without JS.
 */
export function LeftoverCard({
  card,
  targets,
  currency,
  failure,
}: {
  card: LeftoverCardData;
  targets: MoveTargetData[];
  currency: BaseCurrency;
  /** The last failed submit from this card: which button (intent) and its errors. */
  failure: { intent: string; errors: FormErrors } | undefined;
}) {
  const id = (field: string) => `leftover-${card.itemId}-${field}`;
  const e = failure?.errors ?? {};
  // Both forms have an `amount` field, so each shows only the errors of its own intent.
  const move = failure?.intent === "move" ? e : {};
  const off = failure?.intent === "write-off" ? e : {};
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-accent/40 p-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-medium">
          {L.question(formatMoney(card.amount, currency), card.budgetName)}
        </h3>
        {card.available !== card.amount && (
          <p className="text-sm text-muted-foreground">
            {L.availableNow(formatMoney(card.available, currency))}
          </p>
        )}
      </div>
      <FormAlert message={formLevelError(e, ["amount", "toBudgetId", "note"])} />

      {/* <details> opens and closes without JavaScript, so the extra fields stay hidden
          until the user picks that option. */}
      {/* A failed submit reopens its section (without JS the reload closed it). */}
      <details className="group" open={failure?.intent === "move" || undefined}>
        <summary className="cursor-pointer text-sm font-medium underline-offset-4 hover:underline">
          {L.move}
        </summary>
        <Form method="post" className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="itemId" value={card.itemId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={id("to")} label={L.moveTo} error={move.toBudgetId}>
              <select
                id={id("to")}
                name="toBudgetId"
                className={selectClass}
                defaultValue={selectValue(card.defaultTargetId)}
              >
                {targets
                  .filter((t) => t.id !== card.budgetId)
                  .map((t) => (
                    <option key={selectValue(t.id)} value={selectValue(t.id)}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field id={id("move-amount")} label={es.finance.amount} error={move.amount}>
              <Input
                id={id("move-amount")}
                name="amount"
                inputMode="decimal"
                defaultValue={card.amountInput}
                required
              />
            </Field>
            <Field id={id("move-note")} label={es.finance.note} error={move.note}>
              <Input id={id("move-note")} name="note" maxLength={200} />
            </Field>
          </div>
          <div>
            <Button type="submit" size="sm" name="intent" value="move">
              {L.moveSubmit}
            </Button>
          </div>
        </Form>
      </details>

      <details open={failure?.intent === "write-off" || undefined}>
        <summary className="cursor-pointer text-sm font-medium underline-offset-4 hover:underline">
          {L.writeOff}
        </summary>
        <Form method="post" className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="itemId" value={card.itemId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={id("off-amount")} label={es.finance.amount} error={off.amount}>
              <Input
                id={id("off-amount")}
                name="amount"
                inputMode="decimal"
                defaultValue={card.amountInput}
                required
              />
            </Field>
            <Field id={id("off-note")} label={es.finance.note} error={off.note}>
              <Input id={id("off-note")} name="note" maxLength={200} />
            </Field>
          </div>
          <div>
            <Button type="submit" size="sm" name="intent" value="write-off">
              {L.writeOffSubmit}
            </Button>
          </div>
        </Form>
      </details>

      {/* One form, two buttons: the clicked button's name/value is the intent. */}
      <Form method="post" className="flex flex-wrap gap-2">
        <input type="hidden" name="itemId" value={card.itemId} />
        <Button type="submit" variant="outline" size="sm" name="intent" value="keep">
          {L.keep}
        </Button>
        <Button type="submit" variant="ghost" size="sm" name="intent" value="snooze">
          {L.snooze}
        </Button>
      </Form>
    </article>
  );
}
