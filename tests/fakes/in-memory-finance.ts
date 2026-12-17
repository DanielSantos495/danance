import Decimal from "decimal.js";
import type { Budget } from "../../src/domain/finance/budgets.ts";
import type { FixedIncomePeriodRow } from "../../src/domain/finance/fixed-income.ts";
import type { Income } from "../../src/domain/finance/income.ts";
import type { BudgetMonth, LedgerEntry } from "../../src/domain/finance/ledger.ts";
import type { ReviewItem } from "../../src/domain/finance/leftovers.ts";
import type { SavingsGoal } from "../../src/domain/finance/savings.ts";
import type { Period } from "../../src/domain/time/calendar.ts";
import type {
  FinanceRepositories,
  FinanceUnitOfWork,
} from "../../src/ports/finance-unit-of-work.ts";

type Owned<T> = T & { userId: string };

type State = {
  budgets: Owned<Budget>[];
  goals: Owned<SavingsGoal>[];
  incomes: Owned<Income>[];
  ledger: Owned<LedgerEntry>[];
  periods: Owned<FixedIncomePeriodRow>[];
  reviewItems: Owned<ReviewItem>[];
  closes: { userId: string; period: Period }[];
};

// Strip the owner column before handing a row out, and copy it so callers can't mutate state.
function out<T extends { userId: string }>(row: T): Omit<T, "userId"> {
  const { userId: _owner, ...rest } = row;
  return rest;
}

const byNewest = (a: { id: string }, b: { id: string }) => (a.id < b.id ? 1 : -1);
const sum = (values: Decimal[]) => values.reduce((total, v) => total.plus(v), new Decimal(0));

/**
 * Fake finance storage: the same contracts as the Drizzle adapters, over arrays.
 * `write` snapshots the arrays and restores them if `work` throws, so it rolls back like a
 * Postgres transaction. Rows are replaced, never mutated in place, so a shallow copy of
 * each array is a complete snapshot (Decimals are immutable and can be shared).
 */
export function createInMemoryFinance() {
  let state: State = {
    budgets: [],
    goals: [],
    incomes: [],
    ledger: [],
    periods: [],
    reviewItems: [],
    closes: [],
  };

  const repos: FinanceRepositories = {
    budgets: {
      async listActive(userId) {
        return state.budgets
          .filter((b) => b.userId === userId && b.status === "active")
          .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1))
          .map(out);
      },
      async listAll(userId) {
        return state.budgets
          .filter((b) => b.userId === userId)
          .sort(
            (a, b) =>
              a.status.localeCompare(b.status) ||
              a.sortOrder - b.sortOrder ||
              (a.id < b.id ? -1 : 1),
          )
          .map(out);
      },
      async find(userId, id) {
        const row = state.budgets.find((b) => b.userId === userId && b.id === id);
        return row ? out(row) : null;
      },
      async insert(userId, budget) {
        state.budgets = [...state.budgets, { ...budget, userId }];
      },
      async update(userId, budget) {
        state.budgets = state.budgets.map((b) =>
          b.userId === userId && b.id === budget.id ? { ...budget, userId } : b,
        );
      },
    },

    goals: {
      async findActive(userId, budgetId) {
        const row = state.goals.find(
          (g) => g.userId === userId && g.budgetId === budgetId && g.status === "active",
        );
        return row ? out(row) : null;
      },
      async find(userId, id) {
        const row = state.goals.find((g) => g.userId === userId && g.id === id);
        return row ? out(row) : null;
      },
      async listAll(userId) {
        return state.goals
          .filter((g) => g.userId === userId)
          .sort(byNewest)
          .map(out);
      },
      async listPendingAcknowledgement(userId) {
        return state.goals
          .filter((g) => g.userId === userId && g.status === "completed" && !g.acknowledgedAt)
          .map(out);
      },
      async insert(userId, goal) {
        if (state.goals.some((g) => g.budgetId === goal.budgetId && g.status === "active")) {
          if (goal.status === "active") throw new Error("savings_goal_one_active_idx");
        }
        state.goals = [...state.goals, { ...goal, userId }];
      },
      async update(userId, goal) {
        state.goals = state.goals.map((g) =>
          g.userId === userId && g.id === goal.id ? { ...goal, userId } : g,
        );
      },
    },

    incomes: {
      async insert(userId, income) {
        state.incomes = [...state.incomes, { ...income, userId }];
      },
      async find(userId, id) {
        const row = state.incomes.find((i) => i.userId === userId && i.id === id);
        return row ? out(row) : null;
      },
      async markVoided(userId, id, reason, at) {
        const row = state.incomes.find((i) => i.userId === userId && i.id === id && !i.voidedAt);
        if (!row) return false;
        state.incomes = state.incomes.map((i) =>
          i === row ? { ...i, voidedAt: at, voidReason: reason } : i,
        );
        return true;
      },
      async listBetween(userId, from, to) {
        return state.incomes
          .filter((i) => i.userId === userId && i.receivedOn >= from && i.receivedOn <= to)
          .sort((a, b) =>
            a.receivedOn === b.receivedOn ? byNewest(a, b) : a.receivedOn < b.receivedOn ? 1 : -1,
          )
          .map(out);
      },
      async monthlyTotals(userId, fromPeriod, toPeriod) {
        const totals = new Map<string, Decimal>();
        for (const i of state.incomes) {
          const period = i.receivedOn.slice(0, 7);
          if (i.userId !== userId || i.voidedAt || period < fromPeriod || period > toPeriod)
            continue;
          totals.set(period, (totals.get(period) ?? new Decimal(0)).plus(i.amount));
        }
        return [...totals.entries()]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([period, total]) => ({ period: period as Period, total }));
      },
    },

    ledger: {
      async append(userId, entries) {
        state.ledger = [...state.ledger, ...entries.map((e) => ({ ...e, userId }))];
      },
      async find(userId, id) {
        const row = state.ledger.find((e) => e.userId === userId && e.id === id);
        return row ? out(row) : null;
      },
      async voidByIncome(userId, incomeId, reason, at) {
        return voidWhere((e) => e.userId === userId && e.incomeId === incomeId, reason, at);
      },
      async voidById(userId, id, reason, at) {
        return voidWhere((e) => e.userId === userId && e.id === id, reason, at);
      },
      async voidByTransferGroup(userId, groupId, reason, at) {
        return voidWhere((e) => e.userId === userId && e.transferGroupId === groupId, reason, at);
      },
      async balances(userId, upTo) {
        const totals = new Map<string | null, Decimal>();
        for (const e of state.ledger) {
          if (e.userId !== userId || e.voidedAt) continue;
          if (upTo && e.occurredOn > upTo) continue;
          totals.set(e.budgetId, (totals.get(e.budgetId) ?? new Decimal(0)).plus(e.amount));
        }
        return totals;
      },
      async monthTotals(userId, from, to) {
        const live = state.ledger.filter((e) => e.userId === userId && !e.voidedAt);
        const ids = [...new Set(live.map((e) => e.budgetId))];
        return ids.map((budgetId): BudgetMonth => {
          const rows = live.filter((e) => e.budgetId === budgetId);
          const inRange = rows.filter((e) => e.occurredOn >= from && e.occurredOn <= to);
          return {
            budgetId,
            available: sum(rows.map((e) => e.amount)),
            assigned: sum(
              inRange
                .filter((e) => ["allocation", "transfer_in", "transfer_out"].includes(e.type))
                .map((e) => e.amount),
            ),
            spent: sum(inRange.filter((e) => e.type === "expense").map((e) => e.amount)).neg(),
          };
        });
      },
      async list(userId, filter) {
        if (filter.incomeIds && filter.incomeIds.length === 0) return [];
        return state.ledger
          .filter(
            (e) =>
              e.userId === userId &&
              (!filter.from || e.occurredOn >= filter.from) &&
              (!filter.to || e.occurredOn <= filter.to) &&
              (!filter.types || filter.types.includes(e.type)) &&
              (filter.budgetId === undefined || e.budgetId === filter.budgetId) &&
              (!filter.incomeIds ||
                (e.incomeId !== null && filter.incomeIds.includes(e.incomeId))) &&
              (!filter.transferGroupId || e.transferGroupId === filter.transferGroupId),
          )
          .sort((a, b) =>
            a.occurredOn === b.occurredOn ? byNewest(a, b) : a.occurredOn < b.occurredOn ? 1 : -1,
          )
          .map(out);
      },
      async usersWithEntries() {
        return [...new Set(state.ledger.map((e) => e.userId))];
      },
      async hasAny(userId, budgetId) {
        return state.ledger.some(
          (e) => e.userId === userId && (budgetId === undefined || e.budgetId === budgetId),
        );
      },
    },

    fixedIncomePeriods: {
      async find(userId, period) {
        const row = state.periods.find((p) => p.userId === userId && p.period === period);
        return row ? out(row) : null;
      },
      async insert(userId, row) {
        if (state.periods.some((p) => p.userId === userId && p.period === row.period)) return false;
        state.periods = [...state.periods, { ...row, userId }];
        return true;
      },
      async setIncome(userId, period, incomeId) {
        state.periods = state.periods.map((p) =>
          p.userId === userId && p.period === period ? { ...p, incomeId } : p,
        );
      },
    },

    reviewItems: {
      async insertMany(userId, items) {
        let inserted = 0;
        for (const item of items) {
          // Mirrors UNIQUE NULLS NOT DISTINCT (user_id, budget_id, period).
          const exists = state.reviewItems.some(
            (i) => i.userId === userId && i.budgetId === item.budgetId && i.period === item.period,
          );
          if (exists) continue;
          state.reviewItems = [...state.reviewItems, { ...item, userId }];
          inserted += 1;
        }
        return inserted;
      },
      async find(userId, id) {
        const row = state.reviewItems.find((i) => i.userId === userId && i.id === id);
        return row ? out(row) : null;
      },
      async listPending(userId) {
        return state.reviewItems
          .filter((i) => i.userId === userId && i.status === "pending")
          .sort((a, b) => a.period.localeCompare(b.period) || (a.id < b.id ? -1 : 1))
          .map(out);
      },
      async resolve(userId, id, status, at) {
        return updatePending(userId, id, (i) => ({ ...i, status, resolvedAt: at }));
      },
      async snooze(userId, id, until) {
        return updatePending(userId, id, (i) => ({ ...i, nextRemindOn: until }));
      },
      async supersede(userId, ids) {
        for (const id of ids) updatePending(userId, id, (i) => ({ ...i, status: "superseded" }));
      },
    },

    monthCloses: {
      async insert(userId, period) {
        if (state.closes.some((c) => c.userId === userId && c.period === period)) return false;
        state.closes = [...state.closes, { userId, period }];
        return true;
      },
      async listRecent(userId, limit) {
        return state.closes
          .filter((c) => c.userId === userId)
          .map((c) => c.period)
          .sort((a, b) => b.localeCompare(a))
          .slice(0, limit);
      },
    },
  };

  // Replaces the pending item `id` with `change(item)`; false when there was none to change.
  function updatePending(
    userId: string,
    id: string,
    change: (item: Owned<ReviewItem>) => Owned<ReviewItem>,
  ): boolean {
    let changed = false;
    state.reviewItems = state.reviewItems.map((i) => {
      if (i.userId !== userId || i.id !== id || i.status !== "pending") return i;
      changed = true;
      return change(i);
    });
    return changed;
  }

  function voidWhere(match: (e: Owned<LedgerEntry>) => boolean, reason: string | null, at: Date) {
    let changed = 0;
    state.ledger = state.ledger.map((e) => {
      if (!match(e) || e.voidedAt) return e;
      changed += 1;
      return { ...e, voidedAt: at, voidReason: reason };
    });
    return changed;
  }

  // A promise chain stands in for the per-user advisory lock: each write starts only after
  // the previous one settled, so writes never interleave.
  let queue: Promise<unknown> = Promise.resolve();

  const uow: FinanceUnitOfWork = {
    read: repos,
    write(_userId, work) {
      const run = queue.then(async () => {
        const snapshot: State = {
          budgets: [...state.budgets],
          goals: [...state.goals],
          incomes: [...state.incomes],
          ledger: [...state.ledger],
          periods: [...state.periods],
          reviewItems: [...state.reviewItems],
          closes: [...state.closes],
        };
        try {
          return await work(repos);
        } catch (error) {
          state = snapshot;
          throw error;
        }
      });
      queue = run.catch(() => undefined);
      return run;
    },
  };

  return { uow, repos };
}
