import Decimal from "decimal.js";

export const BUDGET_KINDS = ["spending", "savings"] as const;
export const BUDGET_ROLES = ["investment"] as const;
export const BUDGET_STATUSES = ["active", "archived"] as const;

export type BudgetKind = (typeof BUDGET_KINDS)[number];
export type BudgetRole = (typeof BUDGET_ROLES)[number];
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

/** A percentage budget. `savings` budgets are pots (bolsillos) that can hold a goal. */
export type Budget = {
  id: string;
  name: string;
  kind: BudgetKind;
  percentage: Decimal;
  role: BudgetRole | null;
  status: BudgetStatus;
  sortOrder: number;
};

/** What the user can edit on a budget. */
export type BudgetDraft = {
  name: string;
  kind: BudgetKind;
  percentage: Decimal;
  role: BudgetRole | null;
};

export type BudgetIssueCode =
  | "name_required"
  | "name_too_long"
  | "name_taken"
  | "percentage_out_of_range"
  | "percentage_precision"
  | "total_over_100"
  | "role_taken"
  | "role_requires_spending";

export type BudgetIssue = { field: "name" | "percentage" | "role"; code: BudgetIssueCode };

export const MAX_BUDGET_NAME = 40;
const HUNDRED = new Decimal(100);

const sumPercentages = (budgets: Budget[]) =>
  budgets.reduce((sum, b) => sum.plus(b.percentage), new Decimal(0));

/**
 * Validates a draft against the user's *other* active budgets (when editing, the caller
 * leaves the edited budget out). Returns every issue; an empty array means valid.
 */
export function validateBudgetDraft(draft: BudgetDraft, otherActive: Budget[]): BudgetIssue[] {
  const issues: BudgetIssue[] = [];
  const name = draft.name.trim();

  if (name.length === 0) issues.push({ field: "name", code: "name_required" });
  else if (name.length > MAX_BUDGET_NAME) issues.push({ field: "name", code: "name_too_long" });
  else if (otherActive.some((b) => b.name.trim().toLowerCase() === name.toLowerCase())) {
    issues.push({ field: "name", code: "name_taken" });
  }

  const pct = draft.percentage;
  if (!pct.isFinite() || pct.lt(0) || pct.gt(HUNDRED)) {
    issues.push({ field: "percentage", code: "percentage_out_of_range" });
  } else if (pct.decimalPlaces() > 2) {
    // NUMERIC(5,2) stores two decimals; more would be rounded by Postgres, so refuse instead.
    issues.push({ field: "percentage", code: "percentage_precision" });
  } else if (sumPercentages(otherActive).plus(pct).gt(HUNDRED)) {
    issues.push({ field: "percentage", code: "total_over_100" });
  }

  if (draft.role === "investment") {
    if (draft.kind !== "spending") issues.push({ field: "role", code: "role_requires_spending" });
    else if (otherActive.some((b) => b.role === "investment")) {
      issues.push({ field: "role", code: "role_taken" });
    }
  }
  return issues;
}

/** What is left for Unassigned (Sin asignar): 100 minus the active budgets' total. */
export function unassignedPercentage(active: Budget[]): Decimal {
  return HUNDRED.minus(sumPercentages(active));
}
