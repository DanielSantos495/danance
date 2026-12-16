import Decimal from "decimal.js";
import { type BaseCurrency, MINOR_DECIMALS } from "../money/money.ts";
import type { Allocation, DistributionMode } from "./income.ts";

export type DistributionInput = {
  amount: Decimal;
  currency: BaseCurrency;
  mode: DistributionMode;
  /** Active budgets in display order, with their percentages (0–100). */
  budgets: { id: string; percentage: Decimal }[];
  targetBudgetId: string | null;
};

const HUNDRED = new Decimal(100);

/**
 * Splits an income into allocations that add up to the amount exactly, in whole minor units.
 * Zero shares are dropped.
 */
export function distributeIncome(input: DistributionInput): Allocation[] {
  const { amount, mode } = input;
  if (mode === "single") return [{ budgetId: input.targetBudgetId, amount }];
  if (mode === "none") return [{ budgetId: null, amount }];

  // Participants: every budget, then Unassigned with whatever percentage is left over.
  const participants: { budgetId: string | null; percentage: Decimal }[] = input.budgets.map(
    (b) => ({ budgetId: b.id, percentage: b.percentage }),
  );
  const assigned = input.budgets.reduce((sum, b) => sum.plus(b.percentage), new Decimal(0));
  const unassigned = HUNDRED.minus(assigned);
  if (unassigned.gt(0)) participants.push({ budgetId: null, percentage: unassigned });

  // Largest-remainder method (Hamilton's method, also used to assign parliament seats):
  // work in minor units (pesos or cents) so every share is an integer count.
  //  1. Give each participant the floor of its exact share.
  //  2. The floors add up to slightly less than the total; the units still missing go one
  //     by one to the participants whose dropped fractions were largest.
  // The result always sums to the amount exactly, and no share is off by a whole unit.
  const scale = new Decimal(10).pow(MINOR_DECIMALS[input.currency]);
  const totalUnits = amount.times(scale);
  const shares = participants.map((p, index) => {
    const exact = totalUnits.times(p.percentage).div(HUNDRED);
    const units = exact.floor();
    return { ...p, index, units, remainder: exact.minus(units) };
  });
  const floored = shares.reduce((sum, s) => sum.plus(s.units), new Decimal(0));
  let missing = totalUnits.minus(floored).toNumber();

  // Ties go to the earlier participant, so the same input always gives the same split.
  const byRemainder = [...shares].sort(
    (a, b) => b.remainder.comparedTo(a.remainder) || a.index - b.index,
  );
  for (const share of byRemainder) {
    if (missing <= 0) break;
    share.units = share.units.plus(1);
    missing -= 1;
  }

  return shares
    .filter((s) => s.units.gt(0))
    .map((s) => ({ budgetId: s.budgetId, amount: s.units.div(scale) }));
}
