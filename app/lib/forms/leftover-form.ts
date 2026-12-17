import type Decimal from "decimal.js";
import { z } from "zod";
import { budgetRef, id, note, type ParsedForm, parseForm, requiredAmount } from "./finance-fields";

/** One decision on a leftover card, as the dashboard's action receives it. */
export type LeftoverAction =
  | { intent: "move"; itemId: string; toBudgetId: string | null; amount: Decimal; note: string }
  | { intent: "write-off"; itemId: string; amount: Decimal; note: string }
  | { intent: "keep"; itemId: string }
  | { intent: "snooze"; itemId: string };

// Discriminated union on `intent`: Zod picks the object schema by the button that was
// clicked, so "keep" never asks for an amount and "move" always gets a destination.
const schema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("move"),
    itemId: id,
    toBudgetId: budgetRef,
    amount: requiredAmount,
    note,
  }),
  z.object({ intent: z.literal("write-off"), itemId: id, amount: requiredAmount, note }),
  z.object({ intent: z.literal("keep"), itemId: id }),
  z.object({ intent: z.literal("snooze"), itemId: id }),
]);

export function parseLeftoverForm(form: FormData): ParsedForm<LeftoverAction> {
  return parseForm(schema, form);
}
