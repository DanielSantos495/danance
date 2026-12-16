import type { Budget } from "../../domain/finance/budgets.ts";

export interface BudgetRepository {
  /** Active budgets sorted by `sortOrder`, then `id`. */
  listActive(userId: string): Promise<Budget[]>;
  /** Every budget, active first, then archived. */
  listAll(userId: string): Promise<Budget[]>;
  find(userId: string, id: string): Promise<Budget | null>;
  insert(userId: string, budget: Budget): Promise<void>;
  update(userId: string, budget: Budget): Promise<void>;
}
