import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../tests/fakes/fixed-clock.ts";
import { createInMemoryFinance } from "../../../tests/fakes/in-memory-finance.ts";
import { createInMemoryUserSettingsRepository } from "../../../tests/fakes/in-memory-user-settings-repository.ts";
import { createSequentialIds } from "../../../tests/fakes/sequential-ids.ts";
import type { BudgetDraft } from "../../domain/finance/budgets.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { BudgetNotEmptyError, InvalidInputError } from "./errors.ts";

const U = "user-1";
let finance = createInMemoryFinance();
let budgets = createBudgetUseCases({
  uow: finance.uow,
  settings: createInMemoryUserSettingsRepository(),
  clock: createFixedClock("2026-12-10T15:00:00Z"),
  newId: createSequentialIds(),
});

beforeEach(() => {
  finance = createInMemoryFinance();
  budgets = createBudgetUseCases({
    uow: finance.uow,
    settings: createInMemoryUserSettingsRepository(),
    clock: createFixedClock("2026-12-10T15:00:00Z"),
    newId: createSequentialIds(),
  });
});

const draft = (name: string, pct: number | string, overrides: Partial<BudgetDraft> = {}) => ({
  name,
  kind: "spending" as const,
  percentage: new Decimal(pct),
  role: null,
  ...overrides,
});

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

async function fund(budgetId: string, amount: number) {
  await finance.repos.ledger.append(U, [
    {
      id: `entry-${budgetId}-${amount}`,
      budgetId,
      type: amount > 0 ? "allocation" : "expense",
      amount: new Decimal(amount),
      currency: "COP",
      occurredOn: "2026-12-01" as IsoDate,
      incomeId: null,
      transferGroupId: null,
      note: "",
      voidedAt: null,
      voidReason: null,
    },
  ]);
}

describe("budget use cases", () => {
  it("creates budgets until the total reaches 100", async () => {
    await budgets.create(U, draft("Mercado", 60));
    const second = await budgets.create(U, draft("Arriendo", 40));
    expect(second.sortOrder).toBe(1);
    const { budgets: list, unassignedPct } = await budgets.list(U);
    expect(list.map((b) => b.name)).toEqual(["Mercado", "Arriendo"]);
    expect(unassignedPct.toFixed()).toBe("0");
  });

  it("rejects a draft that pushes the total past 100", async () => {
    await budgets.create(U, draft("Mercado", 60));
    expect(await codesOf(budgets.create(U, draft("Arriendo", "40.01")))).toEqual([
      "total_over_100",
    ]);
  });

  it("trims the name", async () => {
    const created = await budgets.create(U, draft("  Mercado  ", 10));
    expect(created.name).toBe("Mercado");
  });

  it("updates a budget, counting only the others toward 100", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await budgets.create(U, draft("Arriendo", 40));
    const updated = await budgets.update(U, mercado.id, draft("Mercado", 60));
    expect(updated.percentage.toFixed()).toBe("60");
  });

  it("refuses to change the kind once the budget has entries", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await fund(mercado.id, 100);
    expect(
      await codesOf(budgets.update(U, mercado.id, draft("Mercado", 50, { kind: "savings" }))),
    ).toEqual(["kind_locked"]);
  });

  it("refuses to archive a budget with money", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await fund(mercado.id, 100);
    await expect(budgets.archive(U, mercado.id)).rejects.toBeInstanceOf(BudgetNotEmptyError);
    await fund(mercado.id, -100);
    await budgets.archive(U, mercado.id);
    const { budgets: list, unassignedPct } = await budgets.list(U);
    expect(list[0]?.status).toBe("archived");
    expect(unassignedPct.toFixed()).toBe("100");
  });

  it("list reports Sin asignar's balance", async () => {
    expect((await budgets.list(U)).unassignedAvailable.toFixed()).toBe("0");
    await finance.repos.ledger.append(U, [
      {
        id: "entry-unassigned",
        budgetId: null,
        type: "allocation",
        amount: new Decimal(70),
        currency: "COP",
        occurredOn: "2026-12-01" as IsoDate,
        incomeId: null,
        transferGroupId: null,
        note: "",
        voidedAt: null,
        voidReason: null,
      },
    ]);
    expect((await budgets.list(U)).unassignedAvailable.toFixed()).toBe("70");
  });

  it("archiving a pot cancels its active goal", async () => {
    const pot = await budgets.create(U, draft("Emergencia", 10, { kind: "savings" }));
    await finance.repos.goals.insert(U, {
      id: "goal-1",
      budgetId: pot.id,
      targetAmount: new Decimal(1000),
      status: "active",
      completedAt: null,
      acknowledgedAt: null,
    });
    await budgets.archive(U, pot.id);
    expect((await finance.repos.goals.find(U, "goal-1"))?.status).toBe("cancelled");
  });

  it("unarchive restores at 0%", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await budgets.archive(U, mercado.id);
    await budgets.create(U, draft("Otro", 100));
    const restored = await budgets.unarchive(U, mercado.id);
    expect(restored.status).toBe("active");
    expect(restored.percentage.toFixed()).toBe("0");
  });

  it("unarchive refuses a name taken by an active budget", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await budgets.archive(U, mercado.id);
    await budgets.create(U, draft("mercado", 10));
    expect(await codesOf(budgets.unarchive(U, mercado.id))).toEqual(["name_taken"]);
  });

  it("lists each budget with its available balance", async () => {
    const mercado = await budgets.create(U, draft("Mercado", 50));
    await fund(mercado.id, 300);
    await fund(mercado.id, -500);
    const { budgets: list } = await budgets.list(U);
    expect(list[0]?.available.toFixed()).toBe("-200");
  });
});
