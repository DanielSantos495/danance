import Decimal from "decimal.js";
import {
  type Budget,
  type BudgetDraft,
  type BudgetIssueCode,
  unassignedPercentage,
  validateBudgetDraft,
} from "../../domain/finance/budgets.ts";
import type { Clock } from "../../ports/clock.ts";
import type { FinanceRepositories, FinanceUnitOfWork } from "../../ports/finance-unit-of-work.ts";
import type { IdGenerator } from "../../ports/id-generator.ts";
import type { UserSettingsRepository } from "../../ports/repositories/user-settings-repository.ts";
import {
  ArchivedBudgetError,
  BudgetNotEmptyError,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";

export type FinanceDeps = {
  uow: FinanceUnitOfWork;
  settings: UserSettingsRepository;
  clock: Clock;
  newId: IdGenerator;
};

export type BudgetCode = BudgetIssueCode | "kind_locked";
export type BudgetWithBalance = Budget & { available: Decimal };

export interface BudgetUseCases {
  /** Every budget (active first) with its balance, plus the Unassigned percentage. */
  list(userId: string): Promise<{
    budgets: BudgetWithBalance[];
    unassignedPct: Decimal;
    /** What Sin asignar holds now. */
    unassignedAvailable: Decimal;
  }>;
  create(userId: string, draft: BudgetDraft): Promise<Budget>;
  update(userId: string, id: string, draft: BudgetDraft): Promise<Budget>;
  archive(userId: string, id: string): Promise<void>;
  unarchive(userId: string, id: string): Promise<Budget>;
}

/** Loads a budget inside a write or fails with NotFoundError. */
export async function requireBudget(repos: FinanceRepositories, userId: string, id: string) {
  const budget = await repos.budgets.find(userId, id);
  if (!budget) throw new NotFoundError("budget");
  return budget;
}

function assertValid(draft: BudgetDraft, others: Budget[]) {
  const issues = validateBudgetDraft(draft, others);
  if (issues.length > 0) throw new InvalidInputError<BudgetCode>(issues);
}

export function createBudgetUseCases(deps: FinanceDeps): BudgetUseCases {
  const { uow, newId } = deps;

  return {
    async list(userId) {
      const [all, balances] = await Promise.all([
        uow.read.budgets.listAll(userId),
        uow.read.ledger.balances(userId),
      ]);
      const active = all.filter((b) => b.status === "active");
      return {
        budgets: all.map((b) => ({ ...b, available: balances.get(b.id) ?? new Decimal(0) })),
        unassignedPct: unassignedPercentage(active),
        unassignedAvailable: balances.get(null) ?? new Decimal(0),
      };
    },

    create(userId, draft) {
      // Read-validate-insert inside one locked write: the 100% check can't race another tab.
      return uow.write(userId, async (repos) => {
        const all = await repos.budgets.listAll(userId);
        const clean = { ...draft, name: draft.name.trim() };
        assertValid(
          clean,
          all.filter((b) => b.status === "active"),
        );
        const budget: Budget = {
          id: newId(),
          ...clean,
          status: "active",
          sortOrder: Math.max(-1, ...all.map((b) => b.sortOrder)) + 1,
        };
        await repos.budgets.insert(userId, budget);
        return budget;
      });
    },

    update(userId, id, draft) {
      return uow.write(userId, async (repos) => {
        const current = await requireBudget(repos, userId, id);
        if (current.status === "archived") throw new ArchivedBudgetError();
        const clean = { ...draft, name: draft.name.trim() };
        const others = (await repos.budgets.listActive(userId)).filter((b) => b.id !== id);
        assertValid(clean, others);
        // A pot's history (allocations, goals) means nothing as a spending budget, and back.
        if (clean.kind !== current.kind) {
          const hasHistory =
            (await repos.ledger.hasAny(userId, id)) ||
            (await repos.goals.findActive(userId, id)) !== null;
          if (hasHistory) {
            throw new InvalidInputError<BudgetCode>([{ field: "kind", code: "kind_locked" }]);
          }
        }
        const updated: Budget = { ...current, ...clean };
        await repos.budgets.update(userId, updated);
        return updated;
      });
    },

    archive(userId, id) {
      return uow.write(userId, async (repos) => {
        const budget = await requireBudget(repos, userId, id);
        if (budget.status === "archived") return;
        const balance = (await repos.ledger.balances(userId)).get(id) ?? new Decimal(0);
        if (!balance.isZero()) throw new BudgetNotEmptyError();
        const goal = await repos.goals.findActive(userId, id);
        if (goal) await repos.goals.update(userId, { ...goal, status: "cancelled" });
        await repos.budgets.update(userId, { ...budget, status: "archived" });
      });
    },

    unarchive(userId, id) {
      return uow.write(userId, async (repos) => {
        const budget = await requireBudget(repos, userId, id);
        if (budget.status === "active") return budget;
        const restored: Budget = { ...budget, status: "active", percentage: new Decimal(0) };
        assertValid(restored, await repos.budgets.listActive(userId));
        await repos.budgets.update(userId, restored);
        return restored;
      });
    },
  };
}
