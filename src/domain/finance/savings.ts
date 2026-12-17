import type Decimal from "decimal.js";
import { type AmountIssue, type BaseCurrency, validateAmount } from "../money/money.ts";

export const SAVINGS_GOAL_STATUSES = ["active", "completed", "cancelled"] as const;
export type SavingsGoalStatus = (typeof SAVINGS_GOAL_STATUSES)[number];

/** A target for a savings pot. At most one active goal per pot. */
export type SavingsGoal = {
  id: string;
  budgetId: string;
  targetAmount: Decimal;
  status: SavingsGoalStatus;
  completedAt: Date | null;
  acknowledgedAt: Date | null;
};

export function isGoalReached(balance: Decimal, target: Decimal): boolean {
  return balance.gte(target);
}

/** A new goal must be a valid amount above what the pot already holds. */
export function validateGoalTarget(
  target: Decimal,
  currency: BaseCurrency,
  balance: Decimal,
): AmountIssue | "not_above_balance" | null {
  const issue = validateAmount(target, currency);
  if (issue) return issue;
  return target.lte(balance) ? "not_above_balance" : null;
}

/** Pots never go negative: a withdrawal is at most the balance. */
export function validateWithdrawal(
  amount: Decimal,
  currency: BaseCurrency,
  balance: Decimal,
): AmountIssue | "exceeds_balance" | null {
  const issue = validateAmount(amount, currency);
  if (issue) return issue;
  return amount.gt(balance) ? "exceeds_balance" : null;
}

/** Progress toward the target as an integer 0–100, floored so 100 means truly reached. */
export function goalProgressPct(balance: Decimal, target: Decimal): number {
  if (target.lte(0)) return 0;
  const pct = balance.div(target).times(100).floor().toNumber();
  return Math.min(100, Math.max(0, pct));
}

export type { Decimal };
