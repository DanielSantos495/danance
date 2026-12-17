import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb } from "../../../../tests/integration/db.ts";
import { createTestUser } from "../../../../tests/integration/users.ts";
import { newId } from "../id.ts";
import {
  budget,
  fixedIncomePeriod,
  income,
  ledgerEntry,
  monthClose,
  reviewItem,
  savingsGoal,
  user,
} from "./index.ts";

beforeEach(resetDb);

// These tests insert straight through Drizzle, bypassing every use case, to prove the
// database itself refuses bad rows: the last line of defense if app code has a bug.
async function newBudget(userId: string, overrides: Partial<typeof budget.$inferInsert> = {}) {
  const id = newId();
  await testDb()
    .insert(budget)
    .values({
      id,
      userId,
      name: `B ${id}`,
      kind: "spending",
      percentage: "10",
      status: "active",
      sortOrder: 0,
      ...overrides,
    });
  return id;
}

// Drizzle wraps driver errors; the Postgres error (with its constraint name) is the cause.
async function constraintOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const cause = (error as { cause?: { constraint?: string } }).cause;
    return cause?.constraint ?? (error as { constraint?: string }).constraint;
  }
  return undefined;
}

describe("finance constraints", () => {
  it("rejects a positive expense", async () => {
    const { id: userId } = await createTestUser();
    const budgetId = await newBudget(userId);
    const insert = testDb().insert(ledgerEntry).values({
      id: newId(),
      userId,
      budgetId,
      type: "expense",
      amount: "100",
      currency: "COP",
      occurredOn: "2026-12-01",
      note: "",
    });
    expect(await constraintOf(insert)).toBe("ledger_entry_sign_check");
  });

  it("accepts a negative expense", async () => {
    const { id: userId } = await createTestUser();
    const budgetId = await newBudget(userId);
    await testDb().insert(ledgerEntry).values({
      id: newId(),
      userId,
      budgetId,
      type: "expense",
      amount: "-100",
      currency: "COP",
      occurredOn: "2026-12-01",
      note: "",
    });
  });

  it("rejects a second active investment budget", async () => {
    const { id: userId } = await createTestUser();
    await newBudget(userId, { role: "investment" });
    expect(await constraintOf(newBudget(userId, { role: "investment" }))).toBe(
      "budget_one_active_investment_idx",
    );
  });

  it("rejects a second active goal on one pot", async () => {
    const { id: userId } = await createTestUser();
    const budgetId = await newBudget(userId, { kind: "savings" });
    const goal = () =>
      testDb()
        .insert(savingsGoal)
        .values({ id: newId(), userId, budgetId, targetAmount: "1000", status: "active" });
    await goal();
    expect(await constraintOf(goal())).toBe("savings_goal_one_active_idx");
  });

  it("rejects a single-mode income without a target", async () => {
    const { id: userId } = await createTestUser();
    const insert = testDb().insert(income).values({
      id: newId(),
      userId,
      amount: "1000",
      currency: "COP",
      receivedOn: "2026-12-01",
      source: "manual",
      distributionMode: "single",
      note: "",
    });
    expect(await constraintOf(insert)).toBe("income_target_check");
  });

  it("rejects a duplicate fixed-income period", async () => {
    const { id: userId } = await createTestUser();
    const row = () =>
      testDb().insert(fixedIncomePeriod).values({ userId, period: "2026-12", status: "skipped" });
    await row();
    expect(await constraintOf(row())).toBe("fixed_income_period_pkey");
  });

  it("rejects a ledger entry pointing at another user's budget", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    const budgetOfA = await newBudget(a.id);
    const insert = testDb().insert(ledgerEntry).values({
      id: newId(),
      userId: b.id,
      budgetId: budgetOfA,
      type: "allocation",
      amount: "100",
      currency: "COP",
      occurredOn: "2026-12-01",
      note: "",
    });
    expect(await constraintOf(insert)).toBe("ledger_entry_budget_fk");
  });

  // Review items: one card per budget per month, and Unassigned (NULL) counts as a budget.
  const reviewRow = (userId: string, overrides: Partial<typeof reviewItem.$inferInsert> = {}) =>
    testDb()
      .insert(reviewItem)
      .values({
        id: newId(),
        userId,
        budgetId: null,
        period: "2026-11",
        amount: "250000",
        status: "pending",
        ...overrides,
      });

  it("review_item is unique per period for Unassigned too", async () => {
    const { id: userId } = await createTestUser();
    await reviewRow(userId);
    // Without NULLS NOT DISTINCT, Postgres would treat the two NULL budget ids as different.
    expect(await constraintOf(reviewRow(userId))).toBe("review_item_user_budget_period_unique");
  });

  it("review_item rejects another user's budget", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    const budgetOfA = await newBudget(a.id);
    expect(await constraintOf(reviewRow(b.id, { budgetId: budgetOfA }))).toBe(
      "review_item_budget_fk",
    );
  });

  it("review_item rejects a zero amount and an unknown status", async () => {
    const { id: userId } = await createTestUser();
    expect(await constraintOf(reviewRow(userId, { amount: "0" }))).toBe(
      "review_item_amount_check",
    );
    expect(await constraintOf(reviewRow(userId, { status: "lost" }))).toBe(
      "review_item_status_check",
    );
    expect(await constraintOf(reviewRow(userId, { period: "2026-13" }))).toBe(
      "review_item_period_check",
    );
  });

  it("month_close has one row per user and period", async () => {
    const { id: userId } = await createTestUser();
    const row = () => testDb().insert(monthClose).values({ userId, period: "2026-11" });
    await row();
    expect(await constraintOf(row())).toBe("month_close_pkey");
  });

  it("deleting a user removes all of their finance rows", async () => {
    const { id: userId } = await createTestUser();
    const budgetId = await newBudget(userId, { kind: "savings" });
    await testDb()
      .insert(savingsGoal)
      .values({ id: newId(), userId, budgetId, targetAmount: "1000", status: "active" });
    await testDb().insert(ledgerEntry).values({
      id: newId(),
      userId,
      budgetId,
      type: "allocation",
      amount: "100",
      currency: "COP",
      occurredOn: "2026-12-01",
      note: "",
    });
    await testDb().delete(user).where(eq(user.id, userId));
    expect(await testDb().select().from(budget)).toEqual([]);
    expect(await testDb().select().from(ledgerEntry)).toEqual([]);
  });
});
