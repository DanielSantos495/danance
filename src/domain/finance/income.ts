import type Decimal from "decimal.js";
import type { BaseCurrency } from "../money/money.ts";
import type { IsoDate } from "../time/calendar.ts";

/** How an income is split: across all budgets, into one budget, or left Unassigned. */
export const DISTRIBUTION_MODES = ["all", "single", "none"] as const;
/** Who registered the income: the user, the hourly job, or the user from a dashboard card. */
export const INCOME_SOURCES = ["manual", "fixed_auto", "fixed_confirmed"] as const;

export type DistributionMode = (typeof DISTRIBUTION_MODES)[number];
export type IncomeSource = (typeof INCOME_SOURCES)[number];

export type Income = {
  id: string;
  amount: Decimal;
  currency: BaseCurrency;
  receivedOn: IsoDate;
  source: IncomeSource;
  distributionMode: DistributionMode;
  targetBudgetId: string | null;
  note: string;
  voidedAt: Date | null;
  voidReason: string | null;
};

/** One budget's share of an income. `budgetId: null` is Unassigned (Sin asignar). */
export type Allocation = { budgetId: string | null; amount: Decimal };
