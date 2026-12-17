import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { createExpenseUseCases } from "./expense-use-cases.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";
import { createLeftoverUseCases } from "./leftover-use-cases.ts";
import { createOverviewUseCases } from "./overview-use-cases.ts";
import { createSavingsUseCases } from "./savings-use-cases.ts";
import { createTransferUseCases } from "./transfer-use-cases.ts";

const U = "user-1";

// November leaves Mercado 500, Inversión 200 and Sin asignar 100 (plus a pot); the clock
// sits on 2026-12-10, and November gets closed before each test.
async function setup() {
  const h = await createFinanceHarness(U);
  const budgets = createBudgetUseCases(h.deps);
  const incomes = createIncomeUseCases(h.deps);
  const expenses = createExpenseUseCases(h.deps);
  const savings = createSavingsUseCases(h.deps);
  const transfers = createTransferUseCases(h.deps);
  const leftovers = createLeftoverUseCases({ ...h.deps, onUserError: () => {} });
  const overview = createOverviewUseCases(h.deps);
  const mercado = await budgets.create(U, draft("Mercado", 50));
  const inversion = await budgets.create(U, draft("Inversión", 20, { role: "investment" }));
  const pot = await budgets.create(U, draft("Emergencia", 20, { kind: "savings" }));
  await incomes.register(U, {
    amount: new Decimal(1000),
    receivedOn: "2026-11-15" as IsoDate,
    note: "",
    mode: "all",
    targetBudgetId: null,
  });
  await leftovers.closeDueMonth(U);
  return { h, expenses, savings, transfers, leftovers, overview, mercado, inversion, pot };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("overview leftovers", () => {
  it("overview shows a leftover card and tag", async () => {
    const view = await s.overview.get(U);
    expect(view.leftoverPeriod).toBe("2026-11");
    const mercado = view.budgets.find((b) => b.id === s.mercado.id);
    expect(mercado?.leftover.toFixed()).toBe("500");
    expect(view.unassigned.leftover.toFixed()).toBe("100");
    const cards = view.pending.filter((c) => c.kind === "leftover");
    expect(cards.map((c) => [c.budgetName, c.amount.toFixed(), c.available.toFixed()])).toEqual(
      expect.arrayContaining([
        ["Mercado", "500", "500"],
        [null, "100", "100"],
        ["Inversión", "200", "200"],
      ]),
    );
    expect(cards).toHaveLength(3);
  });

  it("defaults the move target to the investment budget, never the source", async () => {
    const view = await s.overview.get(U);
    const target = (budgetName: string | null) =>
      view.pending.find((c) => c.kind === "leftover" && c.budgetName === budgetName);
    expect(target("Mercado")).toMatchObject({ defaultTargetId: s.inversion.id });
    // Inversión's own card can't move to itself: the first other target is used instead.
    expect(target("Inversión")).toMatchObject({ defaultTargetId: s.mercado.id });
    expect(view.moveTargets.map((t) => t.name)).toEqual([
      "Mercado",
      "Inversión",
      "Emergencia",
      null,
    ]);
  });

  it("hides a pending item whose budget is empty", async () => {
    await s.expenses.record(U, {
      amount: new Decimal(500),
      spentOn: "2026-12-05" as IsoDate,
      budgetId: s.mercado.id,
      note: "",
    });
    const view = await s.overview.get(U);
    expect(view.pending.some((c) => c.kind === "leftover" && c.budgetName === "Mercado")).toBe(
      false,
    );
    expect(view.budgets.find((b) => b.id === s.mercado.id)?.leftover.toFixed()).toBe("0");
  });

  it("hides a snoozed card but keeps the tag", async () => {
    const item = (await s.h.repos.reviewItems.listPending(U)).find((i) => i.budgetId === null);
    await s.leftovers.snooze(U, item?.id ?? "");
    const view = await s.overview.get(U);
    expect(view.pending.some((c) => c.kind === "leftover" && c.budgetId === null)).toBe(false);
    expect(view.unassigned.leftover.toFixed()).toBe("100");
  });

  it("orders leftover cards after the fixed income and goals", async () => {
    await s.h.settings.save(U, {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal(1000),
      fixedIncomeDay: 1,
    });
    await s.savings.createGoal(U, {
      budgetId: s.pot.id,
      target: new Decimal(250),
      percentage: new Decimal(20),
    });
    await s.transfers.transfer(U, {
      fromBudgetId: s.mercado.id,
      toBudgetId: s.pot.id,
      amount: new Decimal(50),
      occurredOn: "2026-12-10" as IsoDate,
      note: "",
    });
    const kinds = (await s.overview.get(U)).pending.map((c) => c.kind);
    expect(kinds).toEqual(["fixed_income", "goal_completed", "leftover", "leftover", "leftover"]);
  });

  it("shows the unrecorded average once something was written off", async () => {
    expect((await s.overview.get(U)).unrecordedMonthlyAverage).toBeNull();
    const item = (await s.h.repos.reviewItems.listPending(U)).find((i) => i.budgetId === null);
    await s.leftovers.writeOff(U, item?.id ?? "", { amount: new Decimal(40), note: "" });
    expect((await s.overview.get(U)).unrecordedMonthlyAverage?.toFixed()).toBe("40");
  });

  it("moving money between spending budgets keeps the month's assigned total", async () => {
    await createIncomeUseCases(s.h.deps).register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-05" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    const before = await s.overview.get(U);
    await s.transfers.transfer(U, {
      fromBudgetId: null,
      toBudgetId: s.mercado.id,
      amount: new Decimal(100),
      occurredOn: "2026-12-10" as IsoDate,
      note: "",
    });
    const after = await s.overview.get(U);
    // A transfer only moves money: the receiver gains what the source loses.
    expect(after.budgets.find((b) => b.id === s.mercado.id)?.assigned.toFixed()).toBe("600");
    expect(after.unassigned.assigned.toFixed()).toBe("0");
    expect(after.sentence).toEqual(before.sentence);
  });
});
