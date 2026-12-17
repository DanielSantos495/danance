import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb } from "../../../../tests/integration/db.ts";
import { createTestUser } from "../../../../tests/integration/users.ts";
import type { Budget } from "../../../domain/finance/budgets.ts";
import type { Income } from "../../../domain/finance/income.ts";
import type { LedgerEntry } from "../../../domain/finance/ledger.ts";
import type { ReviewItem } from "../../../domain/finance/leftovers.ts";
import type { IsoDate, Period } from "../../../domain/time/calendar.ts";
import { newId } from "../id.ts";
import { createDrizzleFinanceUnitOfWork } from "./drizzle-finance-unit-of-work.ts";

const uow = createDrizzleFinanceUnitOfWork(testDb());
const { budgets, incomes, ledger, goals, fixedIncomePeriods, reviewItems, monthCloses } = uow.read;

beforeEach(resetDb);

const day = (text: string) => text as IsoDate;

function aBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: newId(),
    name: `Budget ${newId().slice(-6)}`,
    kind: "spending",
    percentage: new Decimal(10),
    role: null,
    status: "active",
    sortOrder: 0,
    ...overrides,
  };
}

function anEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: newId(),
    budgetId: null,
    type: "allocation",
    amount: new Decimal(100),
    currency: "COP",
    occurredOn: day("2026-12-05"),
    incomeId: null,
    transferGroupId: null,
    note: "",
    voidedAt: null,
    voidReason: null,
    ...overrides,
  };
}

function anIncome(overrides: Partial<Income> = {}): Income {
  return {
    id: newId(),
    amount: new Decimal(1000),
    currency: "COP",
    receivedOn: day("2026-12-05"),
    source: "manual",
    distributionMode: "none",
    targetBudgetId: null,
    note: "",
    voidedAt: null,
    voidReason: null,
    ...overrides,
  };
}

function anItem(overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    id: newId(),
    budgetId: null,
    period: "2026-11" as Period,
    amount: new Decimal(250_000),
    status: "pending",
    nextRemindOn: null,
    resolvedAt: null,
    ...overrides,
  };
}

describe("finance repositories", () => {
  it("round-trips budgets, incomes, entries, goals and fixed-income periods", async () => {
    const { id: u } = await createTestUser();
    const pot = aBudget({ kind: "savings", percentage: new Decimal("12.5"), sortOrder: 1 });
    await budgets.insert(u, pot);
    expect(await budgets.find(u, pot.id)).toEqual(pot);

    const income = anIncome({ amount: new Decimal("1234.5"), currency: "USD" });
    await incomes.insert(u, income);
    expect(await incomes.find(u, income.id)).toEqual(income);

    const entry = anEntry({ budgetId: pot.id, incomeId: income.id, amount: new Decimal("1234.5") });
    await ledger.append(u, [entry]);
    expect(await ledger.find(u, entry.id)).toEqual(entry);

    const goal = {
      id: newId(),
      budgetId: pot.id,
      targetAmount: new Decimal(5000),
      status: "active" as const,
      completedAt: null,
      acknowledgedAt: null,
    };
    await goals.insert(u, goal);
    expect(await goals.findActive(u, pot.id)).toEqual(goal);

    const period = "2026-12" as Period;
    expect(
      await fixedIncomePeriods.insert(u, { period, status: "registered", incomeId: null }),
    ).toBe(true);
    expect(await fixedIncomePeriods.insert(u, { period, status: "skipped", incomeId: null })).toBe(
      false,
    );
    await fixedIncomePeriods.setIncome(u, period, income.id);
    expect(await fixedIncomePeriods.find(u, period)).toEqual({
      period,
      status: "registered",
      incomeId: income.id,
    });
  });

  it("isolates every finance repository by user", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    const budget = aBudget();
    await budgets.insert(a.id, budget);
    const income = anIncome();
    await incomes.insert(a.id, income);
    const expense = anEntry({ budgetId: budget.id, type: "expense", amount: new Decimal(-50) });
    await ledger.append(a.id, [anEntry({ budgetId: budget.id }), expense]);

    expect(await budgets.find(b.id, budget.id)).toBeNull();
    expect(await budgets.listAll(b.id)).toEqual([]);
    expect(await incomes.find(b.id, income.id)).toBeNull();
    expect(await incomes.listBetween(b.id, day("2026-12-01"), day("2026-12-31"))).toEqual([]);
    expect(await ledger.find(b.id, expense.id)).toBeNull();
    expect((await ledger.balances(b.id)).size).toBe(0);
    expect(await ledger.list(b.id, { types: ["expense"] })).toEqual([]);
    expect(await ledger.hasAny(b.id)).toBe(false);

    expect(await ledger.voidById(b.id, expense.id, "x", new Date())).toBe(0);
    expect(await incomes.markVoided(b.id, income.id, "x", new Date())).toBe(false);
    expect((await ledger.find(a.id, expense.id))?.voidedAt).toBeNull();
    expect((await incomes.find(a.id, income.id))?.voidedAt).toBeNull();
  });

  it("balances ignore voided entries", async () => {
    const { id: u } = await createTestUser();
    const budget = aBudget();
    await budgets.insert(u, budget);
    const voided = anEntry({ budgetId: budget.id, amount: new Decimal(70) });
    await ledger.append(u, [
      anEntry({ budgetId: budget.id, amount: new Decimal(100) }),
      voided,
      anEntry({ budgetId: null, amount: new Decimal(5) }),
    ]);
    expect(await ledger.voidById(u, voided.id, "typo", new Date())).toBe(1);
    expect(await ledger.voidById(u, voided.id, "again", new Date())).toBe(0);
    const balances = await ledger.balances(u);
    expect(balances.get(budget.id)?.toFixed()).toBe("100");
    expect(balances.get(null)?.toFixed()).toBe("5");
  });

  it("monthTotals respects the period range and nets transfers", async () => {
    const { id: u } = await createTestUser();
    const budget = aBudget();
    await budgets.insert(u, budget);
    await ledger.append(u, [
      anEntry({ budgetId: budget.id, amount: new Decimal(300), occurredOn: day("2026-11-30") }),
      anEntry({ budgetId: budget.id, amount: new Decimal(200), occurredOn: day("2026-12-01") }),
      anEntry({
        budgetId: budget.id,
        type: "transfer_in",
        amount: new Decimal(10),
        occurredOn: day("2026-12-02"),
      }),
      anEntry({
        budgetId: budget.id,
        type: "transfer_out",
        amount: new Decimal(-30),
        occurredOn: day("2026-12-03"),
      }),
      anEntry({
        budgetId: budget.id,
        type: "expense",
        amount: new Decimal(-40),
        occurredOn: day("2026-12-31"),
      }),
    ]);
    const [row] = await ledger.monthTotals(u, day("2026-12-01"), day("2026-12-31"));
    expect(row?.budgetId).toBe(budget.id);
    expect(row?.available.toFixed()).toBe("440");
    // Money moved out this month lowers assigned: 200 + 10 in − 30 out.
    expect(row?.assigned.toFixed()).toBe("180");
    expect(row?.spent.toFixed()).toBe("40");
  });

  it("lists incomes newest first and totals months without voided rows", async () => {
    const { id: u } = await createTestUser();
    const early = anIncome({ receivedOn: day("2026-11-03") });
    const late = anIncome({ receivedOn: day("2026-11-20"), amount: new Decimal(500) });
    const voided = anIncome({ receivedOn: day("2026-11-21"), amount: new Decimal(999) });
    for (const income of [early, late, voided]) await incomes.insert(u, income);
    await incomes.markVoided(u, voided.id, null, new Date());
    const listed = await incomes.listBetween(u, day("2026-11-01"), day("2026-11-30"));
    expect(listed.map((i) => i.id)).toEqual([voided.id, late.id, early.id]);
    const totals = await incomes.monthlyTotals(u, "2026-01" as Period, "2026-12" as Period);
    expect(totals.map((t) => [t.period, t.total.toFixed()])).toEqual([["2026-11", "1500"]]);
  });

  it("rolls back the whole write on error", async () => {
    const { id: u } = await createTestUser();
    const budget = aBudget();
    await expect(
      uow.write(u, async (repos) => {
        await repos.budgets.insert(u, budget);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await budgets.find(u, budget.id)).toBeNull();
  });

  it("serializes concurrent budget writes per user", async () => {
    const { id: u } = await createTestUser();
    // Each write reads the current total, then inserts 60% only if it still fits. Without the
    // per-user lock both reads would see 0% and both inserts would land (120%).
    const addSixty = () =>
      uow.write(u, async (repos) => {
        const active = await repos.budgets.listActive(u);
        const total = active.reduce((sum, b) => sum.plus(b.percentage), new Decimal(0));
        // Give the other transaction time to reach the same point.
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (total.plus(60).gt(100)) return false;
        await repos.budgets.insert(u, aBudget({ percentage: new Decimal(60) }));
        return true;
      });
    const results = await Promise.all([addSixty(), addSixty()]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await budgets.listActive(u)).toHaveLength(1);
  });

  it("balances up to a date ignores later entries", async () => {
    const { id: u } = await createTestUser();
    await ledger.append(u, [
      anEntry({ amount: new Decimal(100), occurredOn: day("2026-11-30") }),
      anEntry({ amount: new Decimal(40), occurredOn: day("2026-12-01") }),
    ]);
    expect((await ledger.balances(u, day("2026-11-30"))).get(null)?.toFixed()).toBe("100");
    expect((await ledger.balances(u)).get(null)?.toFixed()).toBe("140");
  });

  it("lists the users with ledger entries", async () => {
    const { id: a } = await createTestUser();
    await createTestUser();
    await ledger.append(a, [anEntry()]);
    expect(await ledger.usersWithEntries()).toEqual([a]);
  });

  it("insertMany skips existing items", async () => {
    const { id: u } = await createTestUser();
    expect(await reviewItems.insertMany(u, [anItem()])).toBe(1);
    // Same user, budget (Sin asignar) and period: the unique constraint makes it a no-op.
    expect(
      await reviewItems.insertMany(u, [anItem(), anItem({ period: "2026-12" as Period })]),
    ).toBe(1);
    expect((await reviewItems.listPending(u)).map((i) => i.period)).toEqual(["2026-11", "2026-12"]);
  });

  it("resolve changes a pending item once", async () => {
    const { id: u } = await createTestUser();
    const item = anItem();
    await reviewItems.insertMany(u, [item]);
    const at = new Date("2026-12-05T15:00:00Z");
    expect(await reviewItems.resolve(u, item.id, "kept", at)).toBe(true);
    expect(await reviewItems.resolve(u, item.id, "moved", at)).toBe(false);
    expect(await reviewItems.find(u, item.id)).toMatchObject({ status: "kept", resolvedAt: at });
    expect(await reviewItems.listPending(u)).toEqual([]);
  });

  it("snoozes and supersedes review items", async () => {
    const { id: u } = await createTestUser();
    const [a, b] = [anItem(), anItem({ period: "2026-10" as Period })];
    await reviewItems.insertMany(u, [a, b]);
    expect(await reviewItems.snooze(u, a.id, day("2026-12-19"))).toBe(true);
    await reviewItems.supersede(u, [b.id]);
    expect(await reviewItems.find(u, a.id)).toMatchObject({ nextRemindOn: "2026-12-19" });
    expect(await reviewItems.find(u, b.id)).toMatchObject({ status: "superseded" });
    expect((await reviewItems.listPending(u)).map((i) => i.id)).toEqual([a.id]);
  });

  it("isolates review items and month closes by user", async () => {
    const { id: a } = await createTestUser();
    const { id: b } = await createTestUser();
    const item = anItem();
    await reviewItems.insertMany(a, [item]);
    await monthCloses.insert(a, "2026-11" as Period);
    expect(await reviewItems.find(b, item.id)).toBeNull();
    expect(await reviewItems.resolve(b, item.id, "kept", new Date())).toBe(false);
    expect(await monthCloses.listRecent(b, 6)).toEqual([]);
  });

  it("listRecent returns the newest closes first", async () => {
    const { id: u } = await createTestUser();
    for (const p of ["2026-09", "2026-11", "2026-10"]) {
      await monthCloses.insert(u, p as Period);
    }
    expect(await monthCloses.insert(u, "2026-11" as Period)).toBe(false);
    expect(await monthCloses.listRecent(u, 2)).toEqual(["2026-11", "2026-10"]);
  });
});
