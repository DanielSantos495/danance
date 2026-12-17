import Decimal from "decimal.js";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Budget } from "../../../domain/finance/budgets.ts";
import type { FixedIncomePeriodRow } from "../../../domain/finance/fixed-income.ts";
import type { Income } from "../../../domain/finance/income.ts";
import type { BudgetMonth, LedgerEntry } from "../../../domain/finance/ledger.ts";
import type { ReviewItem } from "../../../domain/finance/leftovers.ts";
import type { SavingsGoal } from "../../../domain/finance/savings.ts";
import type { BaseCurrency } from "../../../domain/money/money.ts";
import type { IsoDate, Period } from "../../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../../ports/finance-unit-of-work.ts";
import type { LedgerFilter } from "../../../ports/repositories/ledger-repository.ts";
import type { Db } from "../client.ts";
import {
  budget,
  fixedIncomePeriod,
  income,
  ledgerEntry,
  monthClose,
  reviewItem,
  savingsGoal,
} from "../schema/finance.ts";

// The transaction object Drizzle passes to `db.transaction(tx => ...)`. It has the same
// query API as `db`, so every repository below works on either one.
export type DbTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | DbTransaction;

// NUMERIC columns arrive as strings ("100.0000"); write them with 4 decimals, read as Decimal.
const toNumeric = (value: Decimal) => value.toFixed(4);
const dec = (value: string | null) => new Decimal(value ?? 0);

type BudgetRow = typeof budget.$inferSelect;
const toBudget = (row: BudgetRow): Budget => ({
  id: row.id,
  name: row.name,
  kind: row.kind as Budget["kind"],
  percentage: new Decimal(row.percentage),
  role: row.role as Budget["role"],
  status: row.status as Budget["status"],
  sortOrder: row.sortOrder,
});
const budgetValues = (b: Budget) => ({
  name: b.name,
  kind: b.kind,
  percentage: b.percentage.toFixed(2),
  role: b.role,
  status: b.status,
  sortOrder: b.sortOrder,
});

type GoalRow = typeof savingsGoal.$inferSelect;
const toGoal = (row: GoalRow): SavingsGoal => ({
  id: row.id,
  budgetId: row.budgetId,
  targetAmount: new Decimal(row.targetAmount),
  status: row.status as SavingsGoal["status"],
  completedAt: row.completedAt,
  acknowledgedAt: row.acknowledgedAt,
});
const goalValues = (g: SavingsGoal) => ({
  budgetId: g.budgetId,
  targetAmount: toNumeric(g.targetAmount),
  status: g.status,
  completedAt: g.completedAt,
  acknowledgedAt: g.acknowledgedAt,
});

type IncomeRow = typeof income.$inferSelect;
const toIncome = (row: IncomeRow): Income => ({
  id: row.id,
  amount: new Decimal(row.amount),
  currency: row.currency as BaseCurrency,
  receivedOn: row.receivedOn as IsoDate,
  source: row.source as Income["source"],
  distributionMode: row.distributionMode as Income["distributionMode"],
  targetBudgetId: row.targetBudgetId,
  note: row.note,
  voidedAt: row.voidedAt,
  voidReason: row.voidReason,
});

type EntryRow = typeof ledgerEntry.$inferSelect;
const toEntry = (row: EntryRow): LedgerEntry => ({
  id: row.id,
  budgetId: row.budgetId,
  type: row.type as LedgerEntry["type"],
  amount: new Decimal(row.amount),
  currency: row.currency as BaseCurrency,
  occurredOn: row.occurredOn as IsoDate,
  incomeId: row.incomeId,
  transferGroupId: row.transferGroupId,
  note: row.note,
  voidedAt: row.voidedAt,
  voidReason: row.voidReason,
});

type ReviewRow = typeof reviewItem.$inferSelect;
const toReviewItem = (row: ReviewRow): ReviewItem => ({
  id: row.id,
  budgetId: row.budgetId,
  period: row.period as Period,
  amount: new Decimal(row.amount),
  status: row.status as ReviewItem["status"],
  nextRemindOn: row.nextRemindOn as IsoDate | null,
  resolvedAt: row.resolvedAt,
});

/** Adapters for every finance repository port, bound to one executor (pool or transaction). */
export function createDrizzleFinanceRepositories(db: Executor): FinanceRepositories {
  const notVoided = isNull(ledgerEntry.voidedAt);

  // `eq(column, null)` would render `= NULL`, which is never true in SQL; Unassigned rows
  // need `IS NULL` instead.
  const budgetIs = (budgetId: string | null) =>
    budgetId === null ? isNull(ledgerEntry.budgetId) : eq(ledgerEntry.budgetId, budgetId);

  return {
    budgets: {
      async listActive(userId) {
        const rows = await db
          .select()
          .from(budget)
          .where(and(eq(budget.userId, userId), eq(budget.status, "active")))
          .orderBy(asc(budget.sortOrder), asc(budget.id));
        return rows.map(toBudget);
      },
      async listAll(userId) {
        const rows = await db
          .select()
          .from(budget)
          .where(eq(budget.userId, userId))
          .orderBy(asc(budget.status), asc(budget.sortOrder), asc(budget.id));
        return rows.map(toBudget);
      },
      async find(userId, id) {
        const [row] = await db
          .select()
          .from(budget)
          .where(and(eq(budget.userId, userId), eq(budget.id, id)));
        return row ? toBudget(row) : null;
      },
      async insert(userId, b) {
        await db.insert(budget).values({ id: b.id, userId, ...budgetValues(b) });
      },
      async update(userId, b) {
        await db
          .update(budget)
          .set(budgetValues(b))
          .where(and(eq(budget.userId, userId), eq(budget.id, b.id)));
      },
    },

    goals: {
      async findActive(userId, budgetId) {
        const [row] = await db
          .select()
          .from(savingsGoal)
          .where(
            and(
              eq(savingsGoal.userId, userId),
              eq(savingsGoal.budgetId, budgetId),
              eq(savingsGoal.status, "active"),
            ),
          );
        return row ? toGoal(row) : null;
      },
      async find(userId, id) {
        const [row] = await db
          .select()
          .from(savingsGoal)
          .where(and(eq(savingsGoal.userId, userId), eq(savingsGoal.id, id)));
        return row ? toGoal(row) : null;
      },
      async listAll(userId) {
        const rows = await db
          .select()
          .from(savingsGoal)
          .where(eq(savingsGoal.userId, userId))
          .orderBy(desc(savingsGoal.id));
        return rows.map(toGoal);
      },
      async listPendingAcknowledgement(userId) {
        const rows = await db
          .select()
          .from(savingsGoal)
          .where(
            and(
              eq(savingsGoal.userId, userId),
              eq(savingsGoal.status, "completed"),
              isNull(savingsGoal.acknowledgedAt),
            ),
          )
          .orderBy(asc(savingsGoal.completedAt));
        return rows.map(toGoal);
      },
      async insert(userId, g) {
        await db.insert(savingsGoal).values({ id: g.id, userId, ...goalValues(g) });
      },
      async update(userId, g) {
        await db
          .update(savingsGoal)
          .set(goalValues(g))
          .where(and(eq(savingsGoal.userId, userId), eq(savingsGoal.id, g.id)));
      },
    },

    incomes: {
      async insert(userId, i) {
        await db.insert(income).values({
          id: i.id,
          userId,
          amount: toNumeric(i.amount),
          currency: i.currency,
          receivedOn: i.receivedOn,
          source: i.source,
          distributionMode: i.distributionMode,
          targetBudgetId: i.targetBudgetId,
          note: i.note,
          voidedAt: i.voidedAt,
          voidReason: i.voidReason,
        });
      },
      async find(userId, id) {
        const [row] = await db
          .select()
          .from(income)
          .where(and(eq(income.userId, userId), eq(income.id, id)));
        return row ? toIncome(row) : null;
      },
      async markVoided(userId, id, reason, at) {
        const changed = await db
          .update(income)
          .set({ voidedAt: at, voidReason: reason })
          .where(and(eq(income.userId, userId), eq(income.id, id), isNull(income.voidedAt)))
          .returning({ id: income.id });
        return changed.length > 0;
      },
      async listBetween(userId, from, to) {
        const rows = await db
          .select()
          .from(income)
          .where(
            and(
              eq(income.userId, userId),
              gte(income.receivedOn, from),
              lte(income.receivedOn, to),
            ),
          )
          .orderBy(desc(income.receivedOn), desc(income.id));
        return rows.map(toIncome);
      },
      async monthlyTotals(userId, fromPeriod, toPeriod) {
        // to_char(date, 'YYYY-MM') buckets each income into its month; GROUP BY sums them.
        const period = sql<string>`to_char(${income.receivedOn}, 'YYYY-MM')`;
        const rows = await db
          .select({ period, total: sql<string>`sum(${income.amount})` })
          .from(income)
          .where(
            and(
              eq(income.userId, userId),
              isNull(income.voidedAt),
              gte(income.receivedOn, `${fromPeriod}-01`),
              sql`${period} <= ${toPeriod}`,
            ),
          )
          .groupBy(period)
          .orderBy(period);
        return rows.map((row) => ({ period: row.period as Period, total: dec(row.total) }));
      },
    },

    ledger: {
      async append(userId, entries) {
        if (entries.length === 0) return;
        await db.insert(ledgerEntry).values(
          entries.map((e) => ({
            id: e.id,
            userId,
            budgetId: e.budgetId,
            type: e.type,
            amount: toNumeric(e.amount),
            currency: e.currency,
            occurredOn: e.occurredOn,
            incomeId: e.incomeId,
            transferGroupId: e.transferGroupId,
            note: e.note,
            voidedAt: e.voidedAt,
            voidReason: e.voidReason,
          })),
        );
      },
      async find(userId, id) {
        const [row] = await db
          .select()
          .from(ledgerEntry)
          .where(and(eq(ledgerEntry.userId, userId), eq(ledgerEntry.id, id)));
        return row ? toEntry(row) : null;
      },
      async voidByIncome(userId, incomeId, reason, at) {
        const changed = await db
          .update(ledgerEntry)
          .set({ voidedAt: at, voidReason: reason })
          .where(and(eq(ledgerEntry.userId, userId), eq(ledgerEntry.incomeId, incomeId), notVoided))
          .returning({ id: ledgerEntry.id });
        return changed.length;
      },
      async voidById(userId, id, reason, at) {
        const changed = await db
          .update(ledgerEntry)
          .set({ voidedAt: at, voidReason: reason })
          .where(and(eq(ledgerEntry.userId, userId), eq(ledgerEntry.id, id), notVoided))
          .returning({ id: ledgerEntry.id });
        return changed.length;
      },
      async voidByTransferGroup(userId, groupId, reason, at) {
        const changed = await db
          .update(ledgerEntry)
          .set({ voidedAt: at, voidReason: reason })
          .where(
            and(
              eq(ledgerEntry.userId, userId),
              eq(ledgerEntry.transferGroupId, groupId),
              notVoided,
            ),
          )
          .returning({ id: ledgerEntry.id });
        return changed.length;
      },
      async balances(userId, upTo) {
        const conditions = [eq(ledgerEntry.userId, userId), notVoided];
        if (upTo) conditions.push(lte(ledgerEntry.occurredOn, upTo));
        const rows = await db
          .select({
            budgetId: ledgerEntry.budgetId,
            total: sql<string>`sum(${ledgerEntry.amount})`,
          })
          .from(ledgerEntry)
          .where(and(...conditions))
          .groupBy(ledgerEntry.budgetId);
        return new Map(rows.map((row) => [row.budgetId, dec(row.total)]));
      },
      async monthTotals(userId, from, to) {
        // Conditional aggregation: one pass over the user's rows computes three sums at once.
        // FILTER (WHERE ...) restricts what each SUM sees, like an `if` inside a reduce().
        const inRange = sql`${ledgerEntry.occurredOn} BETWEEN ${from} AND ${to}`;
        const rows = await db
          .select({
            budgetId: ledgerEntry.budgetId,
            available: sql<string>`sum(${ledgerEntry.amount})`,
            // Transfers count both legs: money moved out lowers the source's assigned, so a
            // move between budgets never inflates the month's total.
            assigned: sql<string>`sum(${ledgerEntry.amount}) FILTER (WHERE ${inRange} AND ${ledgerEntry.type} IN ('allocation', 'transfer_in', 'transfer_out'))`,
            spent: sql<string>`-sum(${ledgerEntry.amount}) FILTER (WHERE ${inRange} AND ${ledgerEntry.type} = 'expense')`,
          })
          .from(ledgerEntry)
          .where(and(eq(ledgerEntry.userId, userId), notVoided))
          .groupBy(ledgerEntry.budgetId);
        return rows.map(
          (row): BudgetMonth => ({
            budgetId: row.budgetId,
            available: dec(row.available),
            assigned: dec(row.assigned),
            spent: dec(row.spent),
          }),
        );
      },
      async list(userId, filter: LedgerFilter) {
        const conditions = [eq(ledgerEntry.userId, userId)];
        if (filter.from) conditions.push(gte(ledgerEntry.occurredOn, filter.from));
        if (filter.to) conditions.push(lte(ledgerEntry.occurredOn, filter.to));
        if (filter.types) conditions.push(inArray(ledgerEntry.type, [...filter.types]));
        if (filter.budgetId !== undefined) conditions.push(budgetIs(filter.budgetId));
        if (filter.incomeIds) {
          if (filter.incomeIds.length === 0) return [];
          conditions.push(inArray(ledgerEntry.incomeId, [...filter.incomeIds]));
        }
        if (filter.transferGroupId) {
          conditions.push(eq(ledgerEntry.transferGroupId, filter.transferGroupId));
        }
        const rows = await db
          .select()
          .from(ledgerEntry)
          .where(and(...conditions))
          .orderBy(desc(ledgerEntry.occurredOn), desc(ledgerEntry.id));
        return rows.map(toEntry);
      },
      async usersWithEntries() {
        // selectDistinct = SELECT DISTINCT: one row per user, however many entries they have.
        const rows = await db.selectDistinct({ userId: ledgerEntry.userId }).from(ledgerEntry);
        return rows.map((row) => row.userId);
      },
      async hasAny(userId, budgetId) {
        const conditions = [eq(ledgerEntry.userId, userId)];
        if (budgetId !== undefined) conditions.push(eq(ledgerEntry.budgetId, budgetId));
        const [row] = await db
          .select({ id: ledgerEntry.id })
          .from(ledgerEntry)
          .where(and(...conditions))
          .limit(1);
        return row !== undefined;
      },
    },

    fixedIncomePeriods: {
      async find(userId, period) {
        const [row] = await db
          .select()
          .from(fixedIncomePeriod)
          .where(and(eq(fixedIncomePeriod.userId, userId), eq(fixedIncomePeriod.period, period)));
        if (!row) return null;
        return {
          period: row.period as Period,
          status: row.status as FixedIncomePeriodRow["status"],
          incomeId: row.incomeId,
        };
      },
      async insert(userId, row) {
        // ON CONFLICT DO NOTHING + RETURNING: an empty result means the row already existed.
        // That atomic check is what makes the fixed-income job idempotent.
        const inserted = await db
          .insert(fixedIncomePeriod)
          .values({ userId, ...row })
          .onConflictDoNothing()
          .returning({ period: fixedIncomePeriod.period });
        return inserted.length > 0;
      },
      async setIncome(userId, period, incomeId) {
        await db
          .update(fixedIncomePeriod)
          .set({ incomeId })
          .where(and(eq(fixedIncomePeriod.userId, userId), eq(fixedIncomePeriod.period, period)));
      },
    },

    reviewItems: {
      async insertMany(userId, items) {
        if (items.length === 0) return 0;
        // The NULLS NOT DISTINCT unique key makes a repeated close a no-op, Sin asignar included.
        const inserted = await db
          .insert(reviewItem)
          .values(
            items.map((item) => ({
              id: item.id,
              userId,
              budgetId: item.budgetId,
              period: item.period,
              amount: toNumeric(item.amount),
              status: item.status,
              nextRemindOn: item.nextRemindOn,
              resolvedAt: item.resolvedAt,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: reviewItem.id });
        return inserted.length;
      },
      async find(userId, id) {
        const [row] = await db
          .select()
          .from(reviewItem)
          .where(and(eq(reviewItem.userId, userId), eq(reviewItem.id, id)));
        return row ? toReviewItem(row) : null;
      },
      async listPending(userId) {
        const rows = await db
          .select()
          .from(reviewItem)
          .where(and(eq(reviewItem.userId, userId), eq(reviewItem.status, "pending")))
          .orderBy(asc(reviewItem.period), asc(reviewItem.id));
        return rows.map(toReviewItem);
      },
      async resolve(userId, id, status, at) {
        // `status = 'pending'` in the WHERE makes this a compare-and-set: a second click (or a
        // second tab) changes nothing and gets false back.
        const changed = await db
          .update(reviewItem)
          .set({ status, resolvedAt: at })
          .where(
            and(
              eq(reviewItem.userId, userId),
              eq(reviewItem.id, id),
              eq(reviewItem.status, "pending"),
            ),
          )
          .returning({ id: reviewItem.id });
        return changed.length > 0;
      },
      async snooze(userId, id, until) {
        const changed = await db
          .update(reviewItem)
          .set({ nextRemindOn: until })
          .where(
            and(
              eq(reviewItem.userId, userId),
              eq(reviewItem.id, id),
              eq(reviewItem.status, "pending"),
            ),
          )
          .returning({ id: reviewItem.id });
        return changed.length > 0;
      },
      async supersede(userId, ids) {
        if (ids.length === 0) return;
        await db
          .update(reviewItem)
          .set({ status: "superseded" })
          .where(
            and(
              eq(reviewItem.userId, userId),
              inArray(reviewItem.id, ids),
              eq(reviewItem.status, "pending"),
            ),
          );
      },
    },

    monthCloses: {
      async insert(userId, period) {
        const inserted = await db
          .insert(monthClose)
          .values({ userId, period })
          .onConflictDoNothing()
          .returning({ period: monthClose.period });
        return inserted.length > 0;
      },
      async listRecent(userId, limit) {
        const rows = await db
          .select({ period: monthClose.period })
          .from(monthClose)
          .where(eq(monthClose.userId, userId))
          .orderBy(desc(monthClose.period))
          .limit(limit);
        return rows.map((row) => row.period as Period);
      },
    },
  };
}
