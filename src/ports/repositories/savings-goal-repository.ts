import type { SavingsGoal } from "../../domain/finance/savings.ts";

export interface SavingsGoalRepository {
  findActive(userId: string, budgetId: string): Promise<SavingsGoal | null>;
  find(userId: string, id: string): Promise<SavingsGoal | null>;
  /** Every goal, newest first. */
  listAll(userId: string): Promise<SavingsGoal[]>;
  /** Completed goals the user has not dismissed yet (dashboard cards). */
  listPendingAcknowledgement(userId: string): Promise<SavingsGoal[]>;
  insert(userId: string, goal: SavingsGoal): Promise<void>;
  update(userId: string, goal: SavingsGoal): Promise<void>;
}
