import { createBudgetUseCases, type FinanceDeps } from "../application/finance/budget-use-cases.ts";
import { createExpenseUseCases } from "../application/finance/expense-use-cases.ts";
import { createFixedIncomeUseCases } from "../application/finance/fixed-income-use-cases.ts";
import { createIncomeUseCases } from "../application/finance/income-use-cases.ts";
import { createLeftoverUseCases } from "../application/finance/leftover-use-cases.ts";
import { createOverviewUseCases } from "../application/finance/overview-use-cases.ts";
import { createSavingsUseCases } from "../application/finance/savings-use-cases.ts";
import { createTransferUseCases } from "../application/finance/transfer-use-cases.ts";

/**
 * Wires every finance use case from the same dependencies. Shared with the worker's
 * container, so the web app and the job run the exact same business code.
 */
export function buildFinance(
  deps: FinanceDeps & { onUserError: (error: unknown, userId: string) => void },
) {
  const incomes = createIncomeUseCases(deps);
  return {
    budgets: createBudgetUseCases(deps),
    incomes,
    expenses: createExpenseUseCases(deps),
    savings: createSavingsUseCases(deps),
    transfers: createTransferUseCases(deps),
    leftovers: createLeftoverUseCases(deps),
    fixedIncome: createFixedIncomeUseCases({ ...deps, incomes }),
    overview: createOverviewUseCases(deps),
  };
}
