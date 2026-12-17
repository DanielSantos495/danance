import type Decimal from "decimal.js";
import type { BaseCurrency } from "../money/money.ts";
import type { IsoDate } from "../time/calendar.ts";

/** Every kind of ledger movement (spec §8). Phase 1 writes the first five. */
export const LEDGER_ENTRY_TYPES = [
  "allocation",
  "expense",
  "transfer_in",
  "transfer_out",
  "savings_withdrawal",
  "unrecorded_adjustment",
  "investment_funding",
  "portfolio_return",
] as const;

export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

// The sign each type must carry. Amounts are stored signed, so a budget's balance is just
// SUM(amount); the database CHECK enforces this same table.
export const ENTRY_SIGN: Record<LedgerEntryType, 1 | -1> = {
  allocation: 1,
  transfer_in: 1,
  portfolio_return: 1,
  expense: -1,
  transfer_out: -1,
  savings_withdrawal: -1,
  unrecorded_adjustment: -1,
  investment_funding: -1,
};

/**
 * One row of the append-only ledger. `budgetId: null` is Unassigned. Mistakes are never
 * edited: the row gets `voidedAt` and a corrected row is appended.
 */
// Append-only ledger: like a bank statement, past lines never change. Balances are derived
// by summing, so they can always be recomputed and audited.
export type LedgerEntry = {
  id: string;
  budgetId: string | null;
  type: LedgerEntryType;
  amount: Decimal;
  currency: BaseCurrency;
  occurredOn: IsoDate;
  incomeId: string | null;
  transferGroupId: string | null;
  note: string;
  voidedAt: Date | null;
  voidReason: string | null;
};

/** A budget's figures for one month. */
export type BudgetMonth = {
  budgetId: string | null;
  /** All-time balance: what the budget holds now. */
  available: Decimal;
  /** This month's `allocation` + `transfer_in`. */
  assigned: Decimal;
  /** Absolute value of this month's `expense` entries. */
  spent: Decimal;
};
