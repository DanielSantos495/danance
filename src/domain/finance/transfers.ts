import type Decimal from "decimal.js";
import type { BaseCurrency } from "../money/money.ts";
import type { IsoDate } from "../time/calendar.ts";
import type { BudgetKind } from "./budgets.ts";
import type { LedgerEntry } from "./ledger.ts";

/** One side of a transfer. `id: null` with `kind: null` is Sin asignar. */
export type TransferSide = { id: string | null; kind: BudgetKind | null; active: boolean };

export type TransferIssue = {
  field: "from" | "to" | "amount";
  code: "same_budget" | "not_a_source" | "not_a_destination" | "insufficient_funds";
};

/**
 * Rules for moving money between budgets. Pots are never a source (they lose money only
 * through withdrawals), and a transfer can't move more than the source holds right now.
 * The amount's format (positive, minor units) is checked by `validateAmount` before this.
 */
export function validateTransfer(input: {
  from: TransferSide;
  to: TransferSide;
  amount: Decimal;
  available: Decimal;
}): TransferIssue[] {
  const { from, to, amount, available } = input;
  if (!from.active || from.kind === "savings") return [{ field: "from", code: "not_a_source" }];
  if (!to.active) return [{ field: "to", code: "not_a_destination" }];
  if (from.id === to.id) return [{ field: "to", code: "same_budget" }];
  if (amount.gt(available)) return [{ field: "amount", code: "insufficient_funds" }];
  return [];
}

/**
 * The two ledger rows of a transfer: minus on the source, plus on the destination, tied
 * by one `transferGroupId` so they are voided together. They always sum to zero.
 */
// A tuple type `[LedgerEntry, LedgerEntry]`: TypeScript knows there are exactly two
// elements, so `legs[0]` and `legs[1]` are never undefined.
export function transferLegs(input: {
  groupId: string;
  outId: string;
  inId: string;
  from: string | null;
  to: string | null;
  amount: Decimal;
  currency: BaseCurrency;
  occurredOn: IsoDate;
  note: string;
}): [LedgerEntry, LedgerEntry] {
  const shared = {
    currency: input.currency,
    occurredOn: input.occurredOn,
    incomeId: null,
    transferGroupId: input.groupId,
    note: input.note,
    voidedAt: null,
    voidReason: null,
  };
  return [
    {
      ...shared,
      id: input.outId,
      budgetId: input.from,
      type: "transfer_out",
      amount: input.amount.neg(),
    },
    { ...shared, id: input.inId, budgetId: input.to, type: "transfer_in", amount: input.amount },
  ];
}
