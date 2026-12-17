import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { ArchivedBudgetError, InvalidInputError } from "./errors.ts";
import { createExpenseUseCases, type ExpenseInput } from "./expense-use-cases.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";

const U = "user-1";
let h: Awaited<ReturnType<typeof createFinanceHarness>>;
let budgets: ReturnType<typeof createBudgetUseCases>;
let incomes: ReturnType<typeof createIncomeUseCases>;
let expenses: ReturnType<typeof createExpenseUseCases>;

beforeEach(async () => {
  h = await createFinanceHarness(U);
  budgets = createBudgetUseCases(h.deps);
  incomes = createIncomeUseCases(h.deps);
  expenses = createExpenseUseCases(h.deps);
});

const input = (amount: number | string, budgetId: string | null): ExpenseInput => ({
  amount: new Decimal(amount),
  spentOn: "2026-12-10" as IsoDate,
  budgetId,
  note: "",
});

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

describe("expense use cases", () => {
  it("overspending is allowed and shows a negative balance", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await incomes.register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-10" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    const entry = await expenses.record(U, input(600, mercado.id));
    expect(entry.type).toBe("expense");
    expect(entry.amount.toFixed()).toBe("-600");
    const balance = (await h.repos.ledger.balances(U)).get(mercado.id);
    expect(balance?.toFixed()).toBe("-100");
  });

  it("records an expense on Unassigned", async () => {
    await expenses.record(U, input(50, null));
    expect((await h.repos.ledger.balances(U)).get(null)?.toFixed()).toBe("-50");
  });

  it("expenses cannot come from a pot", async () => {
    const pot = await budgets.create(U, draft("Viaje", 10, { kind: "savings" }));
    expect(await codesOf(expenses.record(U, input(10, pot.id)))).toEqual(["not_spending"]);
  });

  it("rejects archived budgets, future dates and bad amounts", async () => {
    const old = await budgets.create(U, draft("Viejo", 0));
    await budgets.archive(U, old.id);
    expect(await codesOf(expenses.record(U, input(10, old.id)))).toEqual(["target_unavailable"]);
    expect(
      await codesOf(expenses.record(U, { ...input(10, null), spentOn: "2026-12-11" as IsoDate })),
    ).toEqual(["future_date"]);
    expect(await codesOf(expenses.record(U, input("1.5", null)))).toEqual(["too_many_decimals"]);
  });

  it("void and correct", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const first = await expenses.record(U, input(100, mercado.id));
    const fixed = await expenses.correct(U, first.id, input(120, mercado.id));
    expect(fixed.amount.toFixed()).toBe("-120");
    expect((await h.repos.ledger.find(U, first.id))?.voidReason).toBe("Corregido");
    await expenses.void(U, fixed.id, "no era");
    expect((await h.repos.ledger.balances(U)).size).toBe(0);
  });

  it("refuses to correct an expense that is already voided", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const first = await expenses.record(U, input(100, mercado.id));
    await expenses.correct(U, first.id, input(120, mercado.id));
    expect(await codesOf(expenses.correct(U, first.id, input(130, mercado.id)))).toEqual([
      "already_voided",
    ]);
    expect((await h.repos.ledger.balances(U)).get(mercado.id)?.toFixed()).toBe("-120");
  });

  it("refuses to void an expense of an archived budget", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    const spent = await expenses.record(U, input(100, mercado.id));
    await expenses.record(U, { ...input(100, null) });
    // Bring the budget back to zero so it can be archived.
    await h.repos.ledger.append(U, [
      {
        id: "refill",
        budgetId: mercado.id,
        type: "allocation",
        amount: new Decimal(100),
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
    await expect(expenses.void(U, spent.id, null)).rejects.toBeInstanceOf(ArchivedBudgetError);
  });

  it("listMonth filters by budget and totals live expenses", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await expenses.record(U, input(100, mercado.id));
    const voided = await expenses.record(U, input(40, mercado.id));
    await expenses.void(U, voided.id, null);
    await expenses.record(U, input(30, null));
    await expenses.record(U, { ...input(999, null), spentOn: "2026-11-30" as IsoDate });
    const month = await expenses.listMonth(U, "2026-12" as Period);
    expect(month.expenses).toHaveLength(3);
    expect(month.totalsByBudget.map((t) => [t.budgetId, t.total.toFixed()])).toEqual([
      [mercado.id, "100"],
      [null, "30"],
    ]);
    const onlyMercado = await expenses.listMonth(U, "2026-12" as Period, mercado.id);
    expect(onlyMercado.expenses).toHaveLength(2);
  });
});
