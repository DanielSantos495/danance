import type { BudgetRepository } from "./repositories/budget-repository.ts";
import type { FixedIncomePeriodRepository } from "./repositories/fixed-income-period-repository.ts";
import type { IncomeRepository } from "./repositories/income-repository.ts";
import type { LedgerRepository } from "./repositories/ledger-repository.ts";
import type { MonthCloseRepository } from "./repositories/month-close-repository.ts";
import type { ReviewItemRepository } from "./repositories/review-item-repository.ts";
import type { SavingsGoalRepository } from "./repositories/savings-goal-repository.ts";

export interface FinanceRepositories {
  budgets: BudgetRepository;
  goals: SavingsGoalRepository;
  incomes: IncomeRepository;
  ledger: LedgerRepository;
  fixedIncomePeriods: FixedIncomePeriodRepository;
  reviewItems: ReviewItemRepository;
  monthCloses: MonthCloseRepository;
}

/**
 * Unit of work: groups every finance write into one all-or-nothing step.
 */
// `write` runs `work` in one database transaction that first takes a per-user lock, so two
// browser tabs saving at once run one after the other and both see consistent totals.
// `read` is for plain queries outside any transaction (loaders, dashboards).
export interface FinanceUnitOfWork {
  write<T>(userId: string, work: (repos: FinanceRepositories) => Promise<T>): Promise<T>;
  read: FinanceRepositories;
}
