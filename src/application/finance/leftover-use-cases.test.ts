import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { ArchivedBudgetError, InvalidInputError } from "./errors.ts";
import { createExpenseUseCases } from "./expense-use-cases.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";
import { createLeftoverUseCases } from "./leftover-use-cases.ts";
import { createSavingsUseCases } from "./savings-use-cases.ts";

const U = "user-1";

// November: a 1.000 income → Mercado 500, Emergencia (pot) 300, Sin asignar 200, and Ocio
// overspent by 100. The clock sits on 2026-12-10 in Bogotá, so November is closable.
async function setup() {
  const h = await createFinanceHarness(U);
  const budgets = createBudgetUseCases(h.deps);
  const incomes = createIncomeUseCases(h.deps);
  const expenses = createExpenseUseCases(h.deps);
  const savings = createSavingsUseCases(h.deps);
  const errors: unknown[] = [];
  const leftovers = createLeftoverUseCases({ ...h.deps, onUserError: (e) => errors.push(e) });
  const mercado = await budgets.create(U, draft("Mercado", 50));
  const pot = await budgets.create(U, draft("Emergencia", 30, { kind: "savings" }));
  const ocio = await budgets.create(U, draft("Ocio", 0));
  await incomes.register(U, {
    amount: new Decimal(1000),
    receivedOn: "2026-11-15" as IsoDate,
    note: "",
    mode: "all",
    targetBudgetId: null,
  });
  await expenses.record(U, {
    amount: new Decimal(100),
    spentOn: "2026-11-20" as IsoDate,
    budgetId: ocio.id,
    note: "",
  });
  return { h, budgets, expenses, savings, leftovers, mercado, pot, ocio, errors };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

// Sorted with Sin asignar (null) last, so assertions never depend on id order.
const pending = async () =>
  (await s.h.repos.reviewItems.listPending(U))
    .map((i) => [i.budgetId, i.period, i.amount.toFixed()])
    .sort((a, b) =>
      a[0] === null ? 1 : b[0] === null ? -1 : String(a[0]) < String(b[0]) ? -1 : 1,
    );

async function itemOf(budgetId: string | null) {
  const item = (await s.h.repos.reviewItems.listPending(U)).find((i) => i.budgetId === budgetId);
  if (!item) throw new Error(`no pending item for ${budgetId}`);
  return item;
}

async function codesOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(InvalidInputError);
  return (error as InvalidInputError).issues.map((i) => i.code);
}

const balance = async (id: string | null) =>
  ((await s.h.repos.ledger.balances(U)).get(id) ?? new Decimal(0)).toFixed();

describe("month close", () => {
  it("closes the previous month once per user", async () => {
    expect(await s.leftovers.closeDueMonth(U)).toEqual({ closed: true, items: 2 });
    expect(await s.leftovers.closeDueMonth(U)).toEqual({ closed: false, items: 0 });
    expect(await s.h.repos.monthCloses.listRecent(U, 6)).toEqual(["2026-11"]);
  });

  it("closing twice creates items once", async () => {
    await s.leftovers.closeDueMonth(U);
    await s.leftovers.closeDueMonth(U);
    expect(await pending()).toHaveLength(2);
  });

  it("creates no items for pots or negative balances", async () => {
    await s.leftovers.closeDueMonth(U);
    const budgetIds = (await pending()).map(([id]) => id);
    expect(budgetIds).not.toContain(s.pot.id);
    expect(budgetIds).not.toContain(s.ocio.id);
  });

  it("creates an item for Sin asignar", async () => {
    await s.leftovers.closeDueMonth(U);
    expect(await pending()).toEqual([
      [s.mercado.id, "2026-11", "500"],
      [null, "2026-11", "200"],
    ]);
  });

  it("does not close before the local month ends", async () => {
    await s.leftovers.closeDueMonth(U);
    // 03:00 UTC on Jan 1st is still Dec 31st in Bogotá (UTC-5): December is still open.
    s.h.clock.set("2027-01-01T03:00:00Z");
    expect(await s.leftovers.closeDueMonth(U)).toEqual({ closed: false, items: 0 });
    expect(await s.h.repos.monthCloses.listRecent(U, 6)).toEqual(["2026-11"]);
    s.h.clock.set("2027-01-01T05:00:00Z");
    expect((await s.leftovers.closeDueMonth(U)).closed).toBe(true);
    expect(await s.h.repos.monthCloses.listRecent(U, 6)).toEqual(["2026-12", "2026-11"]);
  });

  it("supersedes older pending items at close", async () => {
    await s.leftovers.closeDueMonth(U);
    const november = await itemOf(s.mercado.id);
    s.h.clock.set("2027-01-01T12:00:00Z");
    await s.leftovers.closeDueMonth(U);
    expect((await s.h.repos.reviewItems.find(U, november.id))?.status).toBe("superseded");
    // One card per budget, now carrying everything left at the end of December.
    expect(await pending()).toEqual([
      [s.mercado.id, "2026-12", "500"],
      [null, "2026-12", "200"],
    ]);
  });

  it("closeDueMonths closes every user with entries", async () => {
    expect(await s.leftovers.closeDueMonths()).toEqual({ closed: 1, items: 2 });
    expect(await s.leftovers.closeDueMonths()).toEqual({ closed: 0, items: 0 });
    expect(s.errors).toEqual([]);
  });
});

describe("leftover review", () => {
  beforeEach(async () => {
    await s.leftovers.closeDueMonth(U);
  });

  it("move transfers the leftover today and resolves the card", async () => {
    const item = await itemOf(s.mercado.id);
    await s.leftovers.move(U, item.id, { toBudgetId: null, amount: new Decimal(200), note: "" });
    expect(await balance(s.mercado.id)).toBe("300");
    expect(await balance(null)).toBe("400");
    expect((await s.h.repos.reviewItems.find(U, item.id))?.status).toBe("moved");
    const [out] = await s.h.repos.ledger.list(U, { types: ["transfer_out"] });
    expect(out?.occurredOn).toBe("2026-12-10");
  });

  it("move is capped by the current balance", async () => {
    await s.expenses.record(U, {
      amount: new Decimal(450),
      spentOn: "2026-12-05" as IsoDate,
      budgetId: s.mercado.id,
      note: "",
    });
    const item = await itemOf(s.mercado.id);
    expect(
      await codesOf(
        s.leftovers.move(U, item.id, { toBudgetId: null, amount: new Decimal(100), note: "" }),
      ),
    ).toEqual(["insufficient_funds"]);
    // A refused move leaves the card pending.
    expect((await s.h.repos.reviewItems.find(U, item.id))?.status).toBe("pending");
  });

  it("move to a pot completes its goal", async () => {
    await s.savings.createGoal(U, {
      budgetId: s.pot.id,
      target: new Decimal(500),
      percentage: new Decimal(30),
    });
    const item = await itemOf(s.mercado.id);
    await s.leftovers.move(U, item.id, {
      toBudgetId: s.pot.id,
      amount: new Decimal(200),
      note: "",
    });
    const [pot] = (await s.savings.list(U)).pots;
    expect(pot?.completedGoals).toHaveLength(1);
  });

  it("write off is dated on the last day of the reviewed month", async () => {
    const item = await itemOf(s.mercado.id);
    await s.leftovers.writeOff(U, item.id, { amount: new Decimal(100), note: "domicilios" });
    const [entry] = await s.leftovers.listAdjustments(U, "2026-11" as Period);
    expect(entry).toMatchObject({
      budgetId: s.mercado.id,
      type: "unrecorded_adjustment",
      occurredOn: "2026-11-30",
      note: "domicilios",
    });
    expect(entry?.amount.toFixed()).toBe("-100");
    expect(await balance(s.mercado.id)).toBe("400");
    expect((await s.h.repos.reviewItems.find(U, item.id))?.status).toBe("written_off");
  });

  it("write off can't exceed the reviewed leftover", async () => {
    const item = await itemOf(s.mercado.id);
    // A December income lifts Mercado to 1.000, but November only left 500 to admit.
    await createIncomeUseCases(s.h.deps).register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-05" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    expect(
      await codesOf(s.leftovers.writeOff(U, item.id, { amount: new Decimal(501), note: "" })),
    ).toEqual(["exceeds_leftover"]);
  });

  it("write off can't exceed the current balance", async () => {
    const item = await itemOf(null);
    // Sin asignar left 200, but 50 of it was spent in December: only 150 remain.
    await s.expenses.record(U, {
      amount: new Decimal(50),
      spentOn: "2026-12-10" as IsoDate,
      budgetId: null,
      note: "",
    });
    expect(
      await codesOf(s.leftovers.writeOff(U, item.id, { amount: new Decimal(151), note: "" })),
    ).toEqual(["insufficient_funds"]);
  });

  it("keep resolves the card and leaves the money", async () => {
    const item = await itemOf(null);
    await s.leftovers.keep(U, item.id);
    expect((await s.h.repos.reviewItems.find(U, item.id))?.status).toBe("kept");
    expect(await balance(null)).toBe("200");
  });

  it("snooze hides the item for the setting's days", async () => {
    const item = await itemOf(null);
    await s.leftovers.snooze(U, item.id);
    // 2026-12-10 + the default 14 days.
    expect((await s.h.repos.reviewItems.find(U, item.id))?.nextRemindOn).toBe("2026-12-24");
  });

  it("refuses a second action on a resolved item", async () => {
    const item = await itemOf(null);
    await s.leftovers.keep(U, item.id);
    expect(await codesOf(s.leftovers.keep(U, item.id))).toEqual(["already_resolved"]);
    expect(
      await codesOf(s.leftovers.writeOff(U, item.id, { amount: new Decimal(1), note: "" })),
    ).toEqual(["already_resolved"]);
  });

  it("voids an unrecorded adjustment and keeps the card resolved", async () => {
    const item = await itemOf(s.mercado.id);
    await s.leftovers.writeOff(U, item.id, { amount: new Decimal(100), note: "" });
    const [entry] = await s.leftovers.listAdjustments(U, "2026-11" as Period);
    await s.leftovers.voidAdjustment(U, entry?.id ?? "", "me equivoqué");
    expect(await balance(s.mercado.id)).toBe("500");
    expect((await s.h.repos.reviewItems.find(U, item.id))?.status).toBe("written_off");
  });

  it("refuses to void an adjustment of an archived budget", async () => {
    const item = await itemOf(s.mercado.id);
    await s.leftovers.writeOff(U, item.id, { amount: new Decimal(100), note: "" });
    // Spend the rest so Mercado can be archived (archiving needs a zero balance).
    await s.expenses.record(U, {
      amount: new Decimal(400),
      spentOn: "2026-12-10" as IsoDate,
      budgetId: s.mercado.id,
      note: "",
    });
    await s.budgets.archive(U, s.mercado.id);
    const [entry] = await s.leftovers.listAdjustments(U, "2026-11" as Period);
    // Voiding would put 100 back into a budget nobody can spend from or see.
    await expect(s.leftovers.voidAdjustment(U, entry?.id ?? "", null)).rejects.toBeInstanceOf(
      ArchivedBudgetError,
    );
    expect(await balance(s.mercado.id)).toBe("0");
  });

  it("averages unrecorded adjustments over closed months", async () => {
    expect(await s.leftovers.unrecordedMonthlyAverage(U)).toBeNull();
    const item = await itemOf(s.mercado.id);
    await s.leftovers.writeOff(U, item.id, { amount: new Decimal(100), note: "" });
    expect((await s.leftovers.unrecordedMonthlyAverage(U))?.toFixed()).toBe("100");
    // December closes with nothing written off: 100 over two closed months.
    s.h.clock.set("2027-01-01T12:00:00Z");
    await s.leftovers.closeDueMonth(U);
    expect((await s.leftovers.unrecordedMonthlyAverage(U))?.toFixed()).toBe("50");
  });
});
