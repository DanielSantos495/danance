import Decimal from "decimal.js";
import fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { InvalidInputError } from "./errors.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";
import { createSavingsUseCases, type WithdrawalInput } from "./savings-use-cases.ts";

const U = "user-1";

async function setup() {
  const h = await createFinanceHarness(U);
  const budgets = createBudgetUseCases(h.deps);
  const incomes = createIncomeUseCases(h.deps);
  const savings = createSavingsUseCases(h.deps);
  const pot = await budgets.create(U, draft("Emergencia", 50, { kind: "savings" }));
  const mercado = await budgets.create(U, draft("Mercado", 50));
  await incomes.register(U, {
    amount: new Decimal(2000),
    receivedOn: "2026-12-10" as IsoDate,
    note: "",
    mode: "all",
    targetBudgetId: null,
  });
  return { h, budgets, incomes, savings, pot, mercado };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

const withdrawal = (
  budgetId: string,
  amount: number | string,
  destinationBudgetId: string | null = null,
): WithdrawalInput => ({
  budgetId,
  amount: new Decimal(amount),
  occurredOn: "2026-12-10" as IsoDate,
  note: "",
  destinationBudgetId,
});

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

const balance = async (id: string) =>
  ((await s.h.repos.ledger.balances(U)).get(id) ?? new Decimal(0)).toFixed();

describe("savings use cases", () => {
  it("goal target must be above the current balance", async () => {
    expect(
      await codesOf(
        s.savings.createGoal(U, {
          budgetId: s.pot.id,
          target: new Decimal(1000),
          percentage: new Decimal(10),
        }),
      ),
    ).toEqual(["not_above_balance"]);
  });

  it("creates a goal and sets the pot's percentage", async () => {
    const goal = await s.savings.createGoal(U, {
      budgetId: s.pot.id,
      target: new Decimal(5000),
      percentage: new Decimal(20),
    });
    expect(goal.status).toBe("active");
    expect((await s.h.repos.budgets.find(U, s.pot.id))?.percentage.toFixed()).toBe("20");
    const [pot] = (await s.savings.list(U)).pots;
    expect(pot?.activeGoal?.id).toBe(goal.id);
    expect(pot?.progressPct).toBe(20);
    expect(
      await codesOf(
        s.savings.createGoal(U, {
          budgetId: s.pot.id,
          target: new Decimal(9000),
          percentage: new Decimal(20),
        }),
      ),
    ).toEqual(["goal_exists"]);
  });

  it("rejects a goal percentage that pushes the total past 100", async () => {
    expect(
      await codesOf(
        s.savings.createGoal(U, {
          budgetId: s.pot.id,
          target: new Decimal(5000),
          percentage: new Decimal(51),
        }),
      ),
    ).toEqual(["total_over_100"]);
  });

  it("goals only go on active pots", async () => {
    expect(
      await codesOf(
        s.savings.createGoal(U, {
          budgetId: s.mercado.id,
          target: new Decimal(5000),
          percentage: new Decimal(10),
        }),
      ),
    ).toEqual(["target_unavailable"]);
  });

  it("withdrawal cannot exceed the pot", async () => {
    expect(await codesOf(s.savings.withdraw(U, withdrawal(s.pot.id, 1001)))).toEqual([
      "exceeds_balance",
    ]);
    await s.savings.withdraw(U, withdrawal(s.pot.id, 1000));
    expect(await balance(s.pot.id)).toBe("0");
  });

  it("withdraw to a destination nets to zero", async () => {
    // Property: whatever valid amount is withdrawn, the two entries cancel out exactly,
    // so a transfer between budgets never creates or destroys money.
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 1000 }), async (amount) => {
        const run = await setup();
        await run.savings.withdraw(U, withdrawal(run.pot.id, amount, run.mercado.id));
        const entries = await run.h.repos.ledger.list(U, {
          types: ["savings_withdrawal", "transfer_in"],
        });
        expect(entries).toHaveLength(2);
        const total = entries.reduce((sum, e) => sum.plus(e.amount), new Decimal(0));
        expect(total.isZero()).toBe(true);
        expect(entries[0]?.transferGroupId).toBe(entries[1]?.transferGroupId);
      }),
      { numRuns: 30 },
    );
  });

  it("withdrawing into another pot can complete that pot's goal", async () => {
    const viaje = await s.budgets.create(U, draft("Viaje", 0, { kind: "savings" }));
    const goal = await s.savings.createGoal(U, {
      budgetId: viaje.id,
      target: new Decimal(300),
      percentage: new Decimal(0),
    });
    await s.savings.withdraw(U, withdrawal(s.pot.id, 300, viaje.id));
    expect((await s.h.repos.goals.find(U, goal.id))?.status).toBe("completed");
  });

  it("refuses withdrawing into the same pot or an archived budget", async () => {
    expect(await codesOf(s.savings.withdraw(U, withdrawal(s.pot.id, 10, s.pot.id)))).toEqual([
      "same_budget",
    ]);
    const old = await s.budgets.create(U, draft("Viejo", 0));
    await s.budgets.archive(U, old.id);
    expect(await codesOf(s.savings.withdraw(U, withdrawal(s.pot.id, 10, old.id)))).toEqual([
      "target_unavailable",
    ]);
  });

  it("void withdrawal restores both balances", async () => {
    const out = await s.savings.withdraw(U, withdrawal(s.pot.id, 400, s.mercado.id));
    expect(await balance(s.pot.id)).toBe("600");
    expect(await balance(s.mercado.id)).toBe("1400");
    await s.savings.voidWithdrawal(U, out.id, "me equivoqué");
    expect(await balance(s.pot.id)).toBe("1000");
    expect(await balance(s.mercado.id)).toBe("1000");
  });

  it("acknowledges a completed goal", async () => {
    const goal = await s.savings.createGoal(U, {
      budgetId: s.pot.id,
      target: new Decimal(1500),
      percentage: new Decimal(50),
    });
    await s.incomes.register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-10" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    expect(await s.h.repos.goals.listPendingAcknowledgement(U)).toHaveLength(1);
    await s.savings.acknowledgeGoal(U, goal.id);
    expect(await s.h.repos.goals.listPendingAcknowledgement(U)).toHaveLength(0);
    const [pot] = (await s.savings.list(U)).pots;
    expect(pot?.completedGoals.map((g) => g.id)).toEqual([goal.id]);
  });
});
