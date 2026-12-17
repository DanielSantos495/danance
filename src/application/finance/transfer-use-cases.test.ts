import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { ArchivedBudgetError, InvalidInputError } from "./errors.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";
import { createSavingsUseCases } from "./savings-use-cases.ts";
import { createTransferUseCases, type TransferInput } from "./transfer-use-cases.ts";

const U = "user-1";

// Mercado 50% / Emergencia (pot) 30% / Sin asignar 20% of a 1.000 income.
async function setup() {
  const h = await createFinanceHarness(U);
  const budgets = createBudgetUseCases(h.deps);
  const incomes = createIncomeUseCases(h.deps);
  const savings = createSavingsUseCases(h.deps);
  const transfers = createTransferUseCases(h.deps);
  const mercado = await budgets.create(U, draft("Mercado", 50));
  const pot = await budgets.create(U, draft("Emergencia", 30, { kind: "savings" }));
  await incomes.register(U, {
    amount: new Decimal(1000),
    receivedOn: "2026-12-10" as IsoDate,
    note: "",
    mode: "all",
    targetBudgetId: null,
  });
  return { h, budgets, savings, transfers, mercado, pot };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const move = (
  fromBudgetId: string | null,
  toBudgetId: string | null,
  amount: number | string,
  occurredOn = "2026-12-10",
): TransferInput => ({
  fromBudgetId,
  toBudgetId,
  amount: new Decimal(amount),
  occurredOn: occurredOn as IsoDate,
  note: "",
});

const balance = async (id: string | null) =>
  ((await s.h.repos.ledger.balances(U)).get(id) ?? new Decimal(0)).toFixed();

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

describe("transfer use cases", () => {
  it("moves money from a spending budget to Sin asignar", async () => {
    const groupId = await s.transfers.transfer(U, move(s.mercado.id, null, 120));
    expect(await balance(s.mercado.id)).toBe("380");
    expect(await balance(null)).toBe("320");
    const list = await s.transfers.listMonth(U, "2026-12" as Period);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: groupId, from: s.mercado.id, to: null, voidedAt: null });
    expect(list[0]?.amount.toFixed()).toBe("120");
  });

  it("refuses more than the source has", async () => {
    expect(await codesOf(s.transfers.transfer(U, move(null, s.mercado.id, 201)))).toEqual([
      "insufficient_funds",
    ]);
  });

  it("refuses a pot as source", async () => {
    expect(await codesOf(s.transfers.transfer(U, move(s.pot.id, s.mercado.id, 1)))).toEqual([
      "not_a_source",
    ]);
  });

  it("rejects a future date", async () => {
    expect(
      await codesOf(s.transfers.transfer(U, move(s.mercado.id, null, 1, "2026-12-11"))),
    ).toEqual(["future_date"]);
  });

  it("rejects fractions of the minor unit", async () => {
    expect(await codesOf(s.transfers.transfer(U, move(s.mercado.id, null, "0.5")))).toEqual([
      "too_many_decimals",
    ]);
  });

  it("a transfer into a pot completes its goal", async () => {
    await s.savings.createGoal(U, {
      budgetId: s.pot.id,
      target: new Decimal(400),
      percentage: new Decimal(30),
    });
    await s.transfers.transfer(U, move(s.mercado.id, s.pot.id, 100));
    const [pot] = (await s.savings.list(U)).pots;
    expect(pot?.activeGoal).toBeNull();
    expect(pot?.completedGoals).toHaveLength(1);
  });

  it("void removes both legs", async () => {
    const groupId = await s.transfers.transfer(U, move(s.mercado.id, null, 120));
    await s.transfers.void(U, groupId, "typo");
    expect(await balance(s.mercado.id)).toBe("500");
    expect(await balance(null)).toBe("200");
    const [row] = await s.transfers.listMonth(U, "2026-12" as Period);
    expect(row?.voidedAt).not.toBeNull();
  });

  it("refuses to void a transfer that would leave a pot negative", async () => {
    const groupId = await s.transfers.transfer(U, move(s.mercado.id, s.pot.id, 100));
    // The pot now has 400; withdrawing 350 leaves 50, below the 100 the void would take back.
    await s.savings.withdraw(U, {
      budgetId: s.pot.id,
      amount: new Decimal(350),
      occurredOn: "2026-12-10" as IsoDate,
      note: "",
      destinationBudgetId: null,
    });
    expect(await codesOf(s.transfers.void(U, groupId, null))).toEqual(["pot_would_go_negative"]);
  });

  it("refuses to void a transfer touching an archived budget", async () => {
    const groupId = await s.transfers.transfer(U, move(null, s.mercado.id, 200));
    // Empty Mercado (700) so it can be archived, then try to void the transfer into it.
    await s.transfers.transfer(U, move(s.mercado.id, null, 700));
    await s.budgets.archive(U, s.mercado.id);
    await expect(s.transfers.void(U, groupId, null)).rejects.toBeInstanceOf(ArchivedBudgetError);
  });

  it("lists only transfers, not pot withdrawals", async () => {
    await s.savings.withdraw(U, {
      budgetId: s.pot.id,
      amount: new Decimal(10),
      occurredOn: "2026-12-10" as IsoDate,
      note: "",
      destinationBudgetId: s.mercado.id,
    });
    expect(await s.transfers.listMonth(U, "2026-12" as Period)).toEqual([]);
  });
});
