import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { BUDGET_KINDS, BUDGET_ROLES, BUDGET_STATUSES } from "../../../domain/finance/budgets.ts";
import { FIXED_INCOME_PERIOD_STATUSES } from "../../../domain/finance/fixed-income.ts";
import { DISTRIBUTION_MODES, INCOME_SOURCES } from "../../../domain/finance/income.ts";
import { ENTRY_SIGN, LEDGER_ENTRY_TYPES } from "../../../domain/finance/ledger.ts";
import { REVIEW_ITEM_STATUSES } from "../../../domain/finance/leftovers.ts";
import { SAVINGS_GOAL_STATUSES } from "../../../domain/finance/savings.ts";
import { BASE_CURRENCIES } from "../../../domain/money/money.ts";
import { user } from "./auth.ts";
import { inList, instant } from "./columns.ts";

// Shared column builders. NUMERIC(20,4) for money and NUMERIC(5,2) for percentages: exact
// decimals, returned as strings by the driver so they never pass through a JS float.
const money = (name: string) => numeric(name, { precision: 20, scale: 4 });
const ownerId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const createdAt = () => instant("created_at").defaultNow().notNull();

export const budget = pgTable(
  "budget",
  {
    id: uuid("id").primaryKey(),
    userId: ownerId(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    percentage: numeric("percentage", { precision: 5, scale: 2 }).notNull(),
    role: text("role"),
    status: text("status").notNull(),
    sortOrder: smallint("sort_order").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Target of the composite foreign keys below: a child row's (user_id, budget_id) must
    // match one of *this user's* budgets, so no row can ever point at another tenant's data.
    unique("budget_user_id_id_key").on(t.userId, t.id),
    // Partial unique index: uniqueness only among rows matching the WHERE, so archived
    // investment budgets don't count against the "one active" rule.
    uniqueIndex("budget_one_active_investment_idx")
      .on(t.userId)
      .where(sql`${t.role} = 'investment' AND ${t.status} = 'active'`),
    index("budget_user_status_sort_idx").on(t.userId, t.status, t.sortOrder),
    check("budget_kind_check", sql`${t.kind} IN (${inList(BUDGET_KINDS)})`),
    check("budget_role_check", sql`${t.role} IN (${inList(BUDGET_ROLES)})`),
    check("budget_status_check", sql`${t.status} IN (${inList(BUDGET_STATUSES)})`),
    check("budget_percentage_check", sql`${t.percentage} BETWEEN 0 AND 100`),
  ],
);

export const savingsGoal = pgTable(
  "savings_goal",
  {
    id: uuid("id").primaryKey(),
    userId: ownerId(),
    budgetId: uuid("budget_id").notNull(),
    targetAmount: money("target_amount").notNull(),
    status: text("status").notNull(),
    createdAt: createdAt(),
    completedAt: instant("completed_at"),
    acknowledgedAt: instant("acknowledged_at"),
  },
  (t) => [
    foreignKey({
      name: "savings_goal_budget_fk",
      columns: [t.userId, t.budgetId],
      foreignColumns: [budget.userId, budget.id],
    }),
    uniqueIndex("savings_goal_one_active_idx").on(t.budgetId).where(sql`${t.status} = 'active'`),
    index("savings_goal_user_status_idx").on(t.userId, t.status),
    check("savings_goal_status_check", sql`${t.status} IN (${inList(SAVINGS_GOAL_STATUSES)})`),
    check("savings_goal_target_check", sql`${t.targetAmount} > 0`),
  ],
);

export const income = pgTable(
  "income",
  {
    id: uuid("id").primaryKey(),
    userId: ownerId(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    // DATE (no time, no zone): the accounting day as the user saw it in their timezone.
    receivedOn: date("received_on").notNull(),
    source: text("source").notNull(),
    distributionMode: text("distribution_mode").notNull(),
    targetBudgetId: uuid("target_budget_id"),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    voidedAt: instant("voided_at"),
    voidReason: text("void_reason"),
  },
  (t) => [
    unique("income_user_id_id_key").on(t.userId, t.id),
    foreignKey({
      name: "income_target_budget_fk",
      columns: [t.userId, t.targetBudgetId],
      foreignColumns: [budget.userId, budget.id],
    }),
    index("income_user_received_idx").on(t.userId, t.receivedOn),
    check("income_amount_check", sql`${t.amount} > 0`),
    check("income_currency_check", sql`${t.currency} IN (${inList(BASE_CURRENCIES)})`),
    check("income_source_check", sql`${t.source} IN (${inList(INCOME_SOURCES)})`),
    check("income_mode_check", sql`${t.distributionMode} IN (${inList(DISTRIBUTION_MODES)})`),
    // A target budget exists exactly when the mode is "single".
    check(
      "income_target_check",
      sql`(${t.targetBudgetId} IS NOT NULL) = (${t.distributionMode} = 'single')`,
    ),
  ],
);

const positiveTypes = LEDGER_ENTRY_TYPES.filter((type) => ENTRY_SIGN[type] === 1);
const negativeTypes = LEDGER_ENTRY_TYPES.filter((type) => ENTRY_SIGN[type] === -1);

export const ledgerEntry = pgTable(
  "ledger_entry",
  {
    id: uuid("id").primaryKey(),
    userId: ownerId(),
    // NULL = Unassigned (Sin asignar).
    budgetId: uuid("budget_id"),
    type: text("type").notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    occurredOn: date("occurred_on").notNull(),
    incomeId: uuid("income_id"),
    transferGroupId: uuid("transfer_group_id"),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
    voidedAt: instant("voided_at"),
    voidReason: text("void_reason"),
  },
  (t) => [
    // Composite FKs use MATCH SIMPLE: when budget_id is NULL (Unassigned) the check is skipped.
    foreignKey({
      name: "ledger_entry_budget_fk",
      columns: [t.userId, t.budgetId],
      foreignColumns: [budget.userId, budget.id],
    }),
    foreignKey({
      name: "ledger_entry_income_fk",
      columns: [t.userId, t.incomeId],
      foreignColumns: [income.userId, income.id],
    }),
    index("ledger_entry_user_budget_idx").on(t.userId, t.budgetId),
    index("ledger_entry_user_occurred_idx").on(t.userId, t.occurredOn),
    index("ledger_entry_user_income_idx").on(t.userId, t.incomeId),
    check("ledger_entry_type_check", sql`${t.type} IN (${inList(LEDGER_ENTRY_TYPES)})`),
    check("ledger_entry_currency_check", sql`${t.currency} IN (${inList(BASE_CURRENCIES)})`),
    // The sign rule from the domain's ENTRY_SIGN table, enforced by the database too.
    check(
      "ledger_entry_sign_check",
      sql`(${t.type} IN (${inList(positiveTypes)}) AND ${t.amount} > 0) OR (${t.type} IN (${inList(negativeTypes)}) AND ${t.amount} < 0)`,
    ),
  ],
);

export const fixedIncomePeriod = pgTable(
  "fixed_income_period",
  {
    userId: ownerId(),
    // YYYY-MM.
    period: text("period").notNull(),
    status: text("status").notNull(),
    incomeId: uuid("income_id"),
    createdAt: createdAt(),
  },
  (t) => [
    // The idempotency key: one row per user per month, so the job can never register twice.
    primaryKey({ name: "fixed_income_period_pkey", columns: [t.userId, t.period] }),
    foreignKey({
      name: "fixed_income_period_income_fk",
      columns: [t.userId, t.incomeId],
      foreignColumns: [income.userId, income.id],
    }),
    check(
      "fixed_income_period_status_check",
      sql`${t.status} IN (${inList(FIXED_INCOME_PERIOD_STATUSES)})`,
    ),
    check("fixed_income_period_format_check", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
  ],
);

// The same YYYY-MM rule as fixed_income_period, shared by the two Phase 2 tables.
const periodFormat = (column: AnyPgColumn) => sql`${column} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`;

export const reviewItem = pgTable(
  "review_item",
  {
    id: uuid("id").primaryKey(),
    userId: ownerId(),
    // NULL = Sin asignar.
    budgetId: uuid("budget_id"),
    // The closed month whose leftover this card reviews (YYYY-MM).
    period: text("period").notNull(),
    amount: money("amount").notNull(),
    status: text("status").notNull(),
    // A local date (user timezone): the "Después" button hides the card until then.
    nextRemindOn: date("next_remind_on"),
    resolvedAt: instant("resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "review_item_budget_fk",
      columns: [t.userId, t.budgetId],
      foreignColumns: [budget.userId, budget.id],
    }),
    // NULLS NOT DISTINCT (Postgres 15+): by default two NULLs are "different", so Sin asignar
    // could get two cards for one month. This makes NULL = NULL for the uniqueness check.
    unique("review_item_user_budget_period_unique")
      .on(t.userId, t.budgetId, t.period)
      .nullsNotDistinct(),
    index("review_item_user_status_idx").on(t.userId, t.status),
    check("review_item_amount_check", sql`${t.amount} > 0`),
    check("review_item_status_check", sql`${t.status} IN (${inList(REVIEW_ITEM_STATUSES)})`),
    check("review_item_period_check", periodFormat(t.period)),
  ],
);

export const monthClose = pgTable(
  "month_close",
  {
    userId: ownerId(),
    // The month that was closed (YYYY-MM).
    period: text("period").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Idempotency key of the month.close job: a month is closed at most once per user.
    primaryKey({ name: "month_close_pkey", columns: [t.userId, t.period] }),
    check("month_close_period_check", periodFormat(t.period)),
  ],
);
