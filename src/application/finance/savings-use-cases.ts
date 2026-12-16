import Decimal from "decimal.js";
import type { Budget } from "../../domain/finance/budgets.ts";
import { validateBudgetDraft } from "../../domain/finance/budgets.ts";
import type { LedgerEntry } from "../../domain/finance/ledger.ts";
import {
  goalProgressPct,
  type SavingsGoal,
  validateGoalTarget,
  validateWithdrawal,
} from "../../domain/finance/savings.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import {
  ArchivedBudgetError,
  type InputIssue,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";
import { completeReachedGoals } from "./goal-completion.ts";
import { cleanText } from "./income-use-cases.ts";
import { userCalendar } from "./user-calendar.ts";

export type WithdrawalInput = {
  budgetId: string;
  amount: Decimal;
  occurredOn: IsoDate;
  note: string;
  /** Budget that receives the money, or null when it simply leaves the pot. */
  destinationBudgetId: string | null;
};

export type PotView = {
  budget: Budget;
  balance: Decimal;
  activeGoal: SavingsGoal | null;
  progressPct: number | null;
  completedGoals: SavingsGoal[];
  /** Withdrawals from this pot, voided ones included, newest first. */
  withdrawals: LedgerEntry[];
};

export interface SavingsUseCases {
  list(userId: string): Promise<{ pots: PotView[] }>;
  createGoal(
    userId: string,
    input: { budgetId: string; target: Decimal; percentage: Decimal },
  ): Promise<SavingsGoal>;
  acknowledgeGoal(userId: string, goalId: string): Promise<void>;
  /** Returns the pot's `savings_withdrawal` entry. */
  withdraw(userId: string, input: WithdrawalInput): Promise<LedgerEntry>;
  voidWithdrawal(userId: string, entryId: string, reason: string | null): Promise<void>;
}

async function requireActivePot(repos: FinanceRepositories, userId: string, budgetId: string) {
  const pot = await repos.budgets.find(userId, budgetId);
  if (!pot || pot.status !== "active" || pot.kind !== "savings") {
    throw new InvalidInputError([{ field: "budgetId", code: "target_unavailable" }]);
  }
  return pot;
}

export function createSavingsUseCases(deps: FinanceDeps): SavingsUseCases {
  const { uow, settings, clock, newId } = deps;

  return {
    async list(userId) {
      const [all, balances, goals, withdrawals] = await Promise.all([
        uow.read.budgets.listActive(userId),
        uow.read.ledger.balances(userId),
        uow.read.goals.listAll(userId),
        uow.read.ledger.list(userId, { types: ["savings_withdrawal"] }),
      ]);
      return {
        pots: all
          .filter((b) => b.kind === "savings")
          .map((budget) => {
            const balance = balances.get(budget.id) ?? new Decimal(0);
            const mine = goals.filter((g) => g.budgetId === budget.id);
            const activeGoal = mine.find((g) => g.status === "active") ?? null;
            return {
              budget,
              balance,
              activeGoal,
              progressPct: activeGoal ? goalProgressPct(balance, activeGoal.targetAmount) : null,
              completedGoals: mine.filter((g) => g.status === "completed"),
              withdrawals: withdrawals.filter((w) => w.budgetId === budget.id),
            };
          }),
      };
    },

    async createGoal(userId, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, async (repos) => {
        const pot = await requireActivePot(repos, userId, input.budgetId);
        if (await repos.goals.findActive(userId, pot.id)) {
          throw new InvalidInputError([{ field: "target", code: "goal_exists" }]);
        }
        const issues: InputIssue[] = [];
        const balance = (await repos.ledger.balances(userId)).get(pot.id) ?? new Decimal(0);
        const targetIssue = validateGoalTarget(input.target, cal.currency, balance);
        if (targetIssue) issues.push({ field: "target", code: targetIssue });
        const others = (await repos.budgets.listActive(userId)).filter((b) => b.id !== pot.id);
        const updatedPot: Budget = { ...pot, percentage: input.percentage };
        issues.push(
          ...validateBudgetDraft(updatedPot, others).filter((i) => i.field === "percentage"),
        );
        if (issues.length > 0) throw new InvalidInputError(issues);
        const goal: SavingsGoal = {
          id: newId(),
          budgetId: pot.id,
          targetAmount: input.target,
          status: "active",
          completedAt: null,
          acknowledgedAt: null,
        };
        await repos.goals.insert(userId, goal);
        await repos.budgets.update(userId, updatedPot);
        return goal;
      });
    },

    acknowledgeGoal(userId, goalId) {
      return uow.write(userId, async (repos) => {
        const goal = await repos.goals.find(userId, goalId);
        if (!goal) throw new NotFoundError("goal");
        if (goal.status !== "completed" || goal.acknowledgedAt) return;
        await repos.goals.update(userId, { ...goal, acknowledgedAt: clock.now() });
      });
    },

    async withdraw(userId, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, async (repos) => {
        const pot = await requireActivePot(repos, userId, input.budgetId);
        const issues: InputIssue[] = [];
        const balance = (await repos.ledger.balances(userId)).get(pot.id) ?? new Decimal(0);
        const amountIssue = validateWithdrawal(input.amount, cal.currency, balance);
        if (amountIssue) issues.push({ field: "amount", code: amountIssue });
        if (input.occurredOn > cal.today) issues.push({ field: "occurredOn", code: "future_date" });
        const note = cleanText(input.note, "note", issues);
        const destinationId = input.destinationBudgetId;
        if (destinationId !== null) {
          if (destinationId === pot.id) {
            issues.push({ field: "destinationBudgetId", code: "same_budget" });
          } else {
            const destination = await repos.budgets.find(userId, destinationId);
            if (!destination || destination.status !== "active") {
              issues.push({ field: "destinationBudgetId", code: "target_unavailable" });
            }
          }
        }
        if (issues.length > 0) throw new InvalidInputError(issues);

        // Every withdrawal gets a transfer group, so voiding it voids both legs together.
        const groupId = newId();
        const base = {
          currency: cal.currency,
          occurredOn: input.occurredOn,
          incomeId: null,
          transferGroupId: groupId,
          note,
          voidedAt: null,
          voidReason: null,
        };
        const out: LedgerEntry = {
          ...base,
          id: newId(),
          budgetId: pot.id,
          type: "savings_withdrawal",
          amount: input.amount.neg(),
        };
        const entries = [out];
        if (destinationId !== null) {
          entries.push({
            ...base,
            id: newId(),
            budgetId: destinationId,
            type: "transfer_in",
            amount: input.amount,
          });
        }
        await repos.ledger.append(userId, entries);
        if (destinationId !== null) {
          await completeReachedGoals(repos, userId, [destinationId], clock.now());
        }
        return out;
      });
    },

    voidWithdrawal(userId, entryId, reason) {
      return uow.write(userId, async (repos) => {
        const issues: InputIssue[] = [];
        const cleanReason = cleanText(reason, "reason", issues) || null;
        if (issues.length > 0) throw new InvalidInputError(issues);
        const entry = await repos.ledger.find(userId, entryId);
        if (!entry || entry.type !== "savings_withdrawal") throw new NotFoundError("withdrawal");
        if (entry.voidedAt) return;
        const legs = entry.transferGroupId
          ? await repos.ledger.list(userId, { transferGroupId: entry.transferGroupId })
          : [entry];
        const balances = await repos.ledger.balances(userId);
        for (const leg of legs) {
          if (leg.voidedAt || leg.budgetId === null) continue;
          const budget = await repos.budgets.find(userId, leg.budgetId);
          if (budget?.status === "archived") throw new ArchivedBudgetError();
          const after = (balances.get(leg.budgetId) ?? new Decimal(0)).minus(leg.amount);
          if (budget?.kind === "savings" && after.lt(0)) {
            throw new InvalidInputError([{ field: "withdrawal", code: "pot_would_go_negative" }]);
          }
        }
        const at = clock.now();
        if (entry.transferGroupId) {
          await repos.ledger.voidByTransferGroup(userId, entry.transferGroupId, cleanReason, at);
        } else {
          await repos.ledger.voidById(userId, entry.id, cleanReason, at);
        }
      });
    },
  };
}
