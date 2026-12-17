import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { ArchivedBudgetError, InvalidInputError } from "./errors.ts";
import { createIncomeUseCases, type IncomeInput } from "./income-use-cases.ts";

let h: Awaited<ReturnType<typeof createFinanceHarness>>;
let budgets: ReturnType<typeof createBudgetUseCases>;
let incomes: ReturnType<typeof createIncomeUseCases>;
const U = "user-1";

beforeEach(async () => {
  h = await createFinanceHarness(U);
  budgets = createBudgetUseCases(h.deps);
  incomes = createIncomeUseCases(h.deps);
});

const input = (amount: number | string, overrides: Partial<IncomeInput> = {}): IncomeInput => ({
  amount: new Decimal(amount),
  receivedOn: "2026-12-10" as IsoDate,
  note: "",
  mode: "all",
  targetBudgetId: null,
  ...overrides,
});

const balancesOf = async () =>
  Object.fromEntries(
    [...(await h.repos.ledger.balances(U)).entries()].map(([k, v]) => [String(k), v.toFixed()]),
  );

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

describe("income use cases", () => {
  it("register all-mode writes one allocation per share and one income", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const arriendo = await budgets.create(U, draft("Arriendo", 30));
    const income = await incomes.register(U, input(1_000_001));
    expect(income.source).toBe("manual");
    expect(income.currency).toBe("COP");
    const entries = await h.repos.ledger.list(U, { incomeIds: [income.id] });
    expect(entries).toHaveLength(3);
    expect(entries.every((e) => e.type === "allocation" && e.occurredOn === "2026-12-10")).toBe(
      true,
    );
    expect(await balancesOf()).toEqual({
      [mercado.id]: "500001",
      [arriendo.id]: "300000",
      null: "200000",
    });
  });

  it("single mode requires an active budget", async () => {
    expect(await codesOf(incomes.register(U, input(100, { mode: "single" })))).toEqual([
      "required",
    ]);
    const old = await budgets.create(U, draft("Viejo", 0));
    await budgets.archive(U, old.id);
    expect(
      await codesOf(incomes.register(U, input(100, { mode: "single", targetBudgetId: old.id }))),
    ).toEqual(["target_unavailable"]);
    const mercado = await budgets.create(U, draft("Mercado", 10));
    await incomes.register(U, input(100, { mode: "single", targetBudgetId: mercado.id }));
    expect(await balancesOf()).toEqual({ [mercado.id]: "100" });
  });

  it("rejects a future date", async () => {
    // 2026-12-11T03:00Z is still 2026-12-10 in Bogotá, so the 11th is in the future.
    h.clock.set("2026-12-11T03:00:00Z");
    expect(
      await codesOf(incomes.register(U, input(100, { receivedOn: "2026-12-11" as IsoDate }))),
    ).toEqual(["future_date"]);
  });

  it("rejects fractions of the minor unit", async () => {
    expect(await codesOf(incomes.register(U, input("0.5")))).toEqual(["too_many_decimals"]);
  });

  it("completes a goal the income reaches and sets the pot to 0%", async () => {
    const pot = await budgets.create(U, draft("Emergencia", 10, { kind: "savings" }));
    await h.repos.goals.insert(U, {
      id: "goal-1",
      budgetId: pot.id,
      targetAmount: new Decimal(100_000),
      status: "active",
      completedAt: null,
      acknowledgedAt: null,
    });
    await incomes.register(U, input(500_000));
    expect((await h.repos.goals.find(U, "goal-1"))?.status).toBe("active");
    await incomes.register(U, input(500_000));
    const goal = await h.repos.goals.find(U, "goal-1");
    expect(goal?.status).toBe("completed");
    expect(goal?.completedAt).toEqual(h.clock.now());
    expect((await h.repos.budgets.find(U, pot.id))?.percentage.toFixed()).toBe("0");
  });

  it("void removes the income's allocations from balances", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const income = await incomes.register(U, input(1000));
    await incomes.void(U, income.id, "duplicado");
    expect(await balancesOf()).toEqual({});
    const stored = await h.repos.incomes.find(U, income.id);
    expect(stored?.voidReason).toBe("duplicado");
    // Voiding twice is a no-op, not an error.
    await incomes.void(U, income.id, null);
    expect((await budgets.list(U)).budgets[0]?.id).toBe(mercado.id);
  });

  it("voiding keeps a completed goal completed", async () => {
    const pot = await budgets.create(U, draft("Emergencia", 100, { kind: "savings" }));
    await h.repos.goals.insert(U, {
      id: "goal-1",
      budgetId: pot.id,
      targetAmount: new Decimal(1000),
      status: "active",
      completedAt: null,
      acknowledgedAt: null,
    });
    await incomes.register(U, input(500));
    const second = await incomes.register(
      U,
      input(500, { mode: "single", targetBudgetId: pot.id }),
    );
    expect((await h.repos.goals.find(U, "goal-1"))?.status).toBe("completed");
    await incomes.void(U, second.id, null);
    expect((await h.repos.goals.find(U, "goal-1"))?.status).toBe("completed");
  });

  it("refuses to void an income touching an archived budget", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 100));
    const income = await incomes.register(U, input(1000));
    // Spend it all so the budget can be archived, then try to void the income.
    await h.repos.ledger.append(U, [
      {
        id: "spend",
        budgetId: mercado.id,
        type: "expense",
        amount: new Decimal(-1000),
        currency: "COP",
        occurredOn: "2026-12-10" as IsoDate,
        incomeId: null,
        transferGroupId: null,
        note: "",
        voidedAt: null,
        voidReason: null,
      },
    ]);
    await budgets.archive(U, mercado.id);
    await expect(incomes.void(U, income.id, null)).rejects.toBeInstanceOf(ArchivedBudgetError);
  });

  it("refuses a void that would leave a pot negative", async () => {
    const pot = await budgets.create(U, draft("Viaje", 100, { kind: "savings" }));
    const income = await incomes.register(U, input(1000));
    await h.repos.ledger.append(U, [
      {
        id: "withdrawal",
        budgetId: pot.id,
        type: "savings_withdrawal",
        amount: new Decimal(-600),
        currency: "COP",
        occurredOn: "2026-12-10" as IsoDate,
        incomeId: null,
        transferGroupId: null,
        note: "",
        voidedAt: null,
        voidReason: null,
      },
    ]);
    expect(await codesOf(incomes.void(U, income.id, null))).toEqual(["pot_would_go_negative"]);
  });

  it("correct replaces the income atomically", async () => {
    await budgets.create(U, draft("Mercado", 100));
    const original = await incomes.register(U, input(1000));
    expect(await codesOf(incomes.correct(U, original.id, input("0.5")))).toEqual([
      "too_many_decimals",
    ]);
    expect((await h.repos.incomes.find(U, original.id))?.voidedAt).toBeNull();
    const fixed = await incomes.correct(U, original.id, input(1200));
    expect((await h.repos.incomes.find(U, original.id))?.voidedAt).not.toBeNull();
    expect(fixed.amount.toFixed()).toBe("1200");
    expect(Object.values(await balancesOf())).toEqual(["1200"]);
  });

  it("refuses to correct an income that is already voided", async () => {
    await budgets.create(U, draft("Mercado", 100));
    const original = await incomes.register(U, input(1000));
    // Two tabs on ?corregir=: the first correction voids the original and re-enters it.
    await incomes.correct(U, original.id, input(1200));
    expect(await codesOf(incomes.correct(U, original.id, input(1300)))).toEqual(["already_voided"]);
    expect(Object.values(await balancesOf())).toEqual(["1200"]);
  });

  it("percentage changes affect only future incomes", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const first = await incomes.register(U, input(1000));
    await budgets.update(U, mercado.id, draft("Mercado", 100));
    await incomes.register(U, input(1000));
    const firstEntries = await h.repos.ledger.list(U, { incomeIds: [first.id] });
    expect(firstEntries.map((e) => e.amount.toFixed()).sort()).toEqual(["500", "500"]);
    expect(await balancesOf()).toEqual({ [mercado.id]: "1500", null: "500" });
  });

  it("listMonth groups allocations by income and totals live incomes", async () => {
    await budgets.create(U, draft("Mercado", 50));
    const a = await incomes.register(U, input(1000, { receivedOn: "2026-12-01" as IsoDate }));
    const b = await incomes.register(U, input(300));
    await incomes.void(U, a.id, null);
    await incomes.register(U, input(999, { receivedOn: "2026-11-30" as IsoDate }));
    const month = await incomes.listMonth(U, "2026-12" as Period);
    expect(month.incomes.map((i) => i.id)).toEqual([b.id, a.id]);
    expect(month.incomes[1]?.allocations).toHaveLength(2);
    expect(month.total.toFixed()).toBe("300");
    const totals = await incomes.monthlyTotals(U);
    expect(totals.map((t) => [t.period, t.total.toFixed()])).toEqual([
      ["2026-11", "999"],
      ["2026-12", "300"],
    ]);
  });
});
