import Decimal from "decimal.js";
import { isGoalReached, type SavingsGoal } from "../../domain/finance/savings.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";

/**
 * After money lands in some budgets, completes every active goal that is now reached and
 * sets that pot's percentage to 0 (spec: a reached goal stops receiving money).
 * Runs inside the caller's `write`, so it commits or rolls back with the income itself.
 */
export async function completeReachedGoals(
  repos: FinanceRepositories,
  userId: string,
  budgetIds: (string | null)[],
  now: Date,
): Promise<SavingsGoal[]> {
  const completed: SavingsGoal[] = [];
  // `Set` removes duplicates; the type guard `(id): id is string` narrows away Unassigned.
  const ids = [...new Set(budgetIds)].filter((id): id is string => id !== null);
  if (ids.length === 0) return completed;
  const balances = await repos.ledger.balances(userId);
  for (const budgetId of ids) {
    const goal = await repos.goals.findActive(userId, budgetId);
    if (!goal) continue;
    const balance = balances.get(budgetId) ?? new Decimal(0);
    if (!isGoalReached(balance, goal.targetAmount)) continue;
    const done: SavingsGoal = { ...goal, status: "completed", completedAt: now };
    await repos.goals.update(userId, done);
    const pot = await repos.budgets.find(userId, budgetId);
    if (pot) await repos.budgets.update(userId, { ...pot, percentage: new Decimal(0) });
    completed.push(done);
  }
  return completed;
}
