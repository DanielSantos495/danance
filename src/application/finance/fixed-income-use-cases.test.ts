import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFinanceHarness, draft } from "../../../tests/fakes/finance-harness.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";
import { createBudgetUseCases } from "./budget-use-cases.ts";
import { InvalidInputError } from "./errors.ts";
import { createFixedIncomeUseCases } from "./fixed-income-use-cases.ts";
import { createIncomeUseCases } from "./income-use-cases.ts";
import { createOverviewUseCases } from "./overview-use-cases.ts";

const U = "user-1";
const DEC: Period = "2026-12" as Period;
let h: Awaited<ReturnType<typeof createFinanceHarness>>;
let incomes: ReturnType<typeof createIncomeUseCases>;
let fixed: ReturnType<typeof createFixedIncomeUseCases>;
let overview: ReturnType<typeof createOverviewUseCases>;
let failures: unknown[];

beforeEach(async () => {
  h = await createFinanceHarness(U);
  incomes = createIncomeUseCases(h.deps);
  failures = [];
  fixed = createFixedIncomeUseCases({
    ...h.deps,
    incomes,
    onUserError: (error) => failures.push(error),
  });
  overview = createOverviewUseCases(h.deps);
  await createBudgetUseCases(h.deps).create(U, draft("Mercado", 50));
});

async function configure(userId: string, day: number, auto: boolean, since: string | null = null) {
  await h.settings.save(userId, {
    ...DEFAULT_SETTINGS,
    fixedIncomeAmount: new Decimal(1_000_000),
    fixedIncomeDay: day,
    fixedIncomeAuto: auto,
    fixedIncomeSince: since as IsoDate | null,
  });
}

// Bogotá is UTC-5: 11:00Z is 06:00 local, 10:59Z is 05:59.
const at = (localDate: string, hour: number) =>
  h.clock.set(`${localDate}T${String(hour + 5).padStart(2, "0")}:00:00Z`);

const liveIncomes = async () =>
  (await h.repos.incomes.listBetween(U, "2026-12-01" as IsoDate, "2026-12-31" as IsoDate)).filter(
    (i) => !i.voidedAt,
  );

describe("fixed income", () => {
  it("registers once when the job runs twice", async () => {
    await configure(U, 10, true);
    at("2026-12-10", 7);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 1 });
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 0 });
    const list = await liveIncomes();
    expect(list).toHaveLength(1);
    expect(list[0]?.source).toBe("fixed_auto");
    expect(list[0]?.receivedOn).toBe("2026-12-10");
    expect((await h.repos.fixedIncomePeriods.find(U, DEC))?.incomeId).toBe(list[0]?.id);
  });

  it("auto registration waits until 06:00 local time", async () => {
    await configure(U, 10, true);
    at("2026-12-10", 5);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 0 });
    at("2026-12-10", 6);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 1 });
  });

  it("catches up within two days, dated on the due day", async () => {
    await configure(U, 10, true);
    at("2026-12-12", 0);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 1 });
    expect((await liveIncomes())[0]?.receivedOn).toBe("2026-12-10");
  });

  it("does not re-register a voided fixed income", async () => {
    await configure(U, 10, true);
    at("2026-12-10", 7);
    await fixed.registerDueAutoIncomes();
    const [income] = await liveIncomes();
    await incomes.void(U, income?.id ?? "", null);
    at("2026-12-11", 7);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 0 });
    expect(await liveIncomes()).toHaveLength(0);
  });

  it("shows a confirm card when the auto window was missed", async () => {
    await configure(U, 10, true);
    at("2026-12-13", 9);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 0 });
    const { pending } = await overview.get(U);
    expect(pending).toEqual([
      { kind: "fixed_income", period: DEC, date: "2026-12-10", amount: new Decimal(1_000_000) },
    ]);
  });

  it("asks instead of registering when auto is set up after the due day", async () => {
    // Salary on the 10th, recorded by hand, then auto turned on the 11th.
    await configure(U, 10, true, "2026-12-11");
    at("2026-12-11", 9);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 0 });
    expect((await overview.get(U)).pending).toEqual([
      { kind: "fixed_income", period: DEC, date: "2026-12-10", amount: new Decimal(1_000_000) },
    ]);
  });

  it("catches up a day-30 income on the 1st of the next month", async () => {
    await configure(U, 30, true);
    at("2026-12-01", 3);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 1 });
    const nov = await h.repos.incomes.listBetween(
      U,
      "2026-11-01" as IsoDate,
      "2026-11-30" as IsoDate,
    );
    expect(nov.map((i) => i.receivedOn)).toEqual(["2026-11-30"]);
    expect(await h.repos.fixedIncomePeriods.find(U, "2026-11" as Period)).not.toBeNull();
  });

  it("keeps last month's card after its catch-up window", async () => {
    await configure(U, 30, false);
    at("2026-12-05", 9);
    expect((await overview.get(U)).pending).toEqual([
      {
        kind: "fixed_income",
        period: "2026-11",
        date: "2026-11-30",
        amount: new Decimal(1_000_000),
      },
    ]);
  });

  it("confirm card disappears after confirm or skip", async () => {
    await configure(U, 10, false);
    at("2026-12-10", 9);
    expect((await overview.get(U)).pending).toHaveLength(1);
    const income = await fixed.confirm(U, {
      period: DEC,
      amount: new Decimal(1_200_000),
      receivedOn: "2026-12-10" as IsoDate,
    });
    expect(income.source).toBe("fixed_confirmed");
    expect((await overview.get(U)).pending).toEqual([]);
    // A second confirm (double click, second tab) is refused instead of registering twice.
    const again = await fixed
      .confirm(U, { period: DEC, amount: new Decimal(1), receivedOn: "2026-12-10" as IsoDate })
      .catch((e: unknown) => e);
    expect(again).toBeInstanceOf(InvalidInputError);
    expect(await liveIncomes()).toHaveLength(1);
  });

  it("skip hides the card without registering", async () => {
    await configure(U, 10, false);
    at("2026-12-10", 9);
    await fixed.skip(U, DEC);
    await fixed.skip(U, DEC);
    expect((await overview.get(U)).pending).toEqual([]);
    expect(await liveIncomes()).toHaveLength(0);
  });

  it("one user's failure does not stop the others", async () => {
    // user-0 has an amount COP can't hold (half a peso), so registering it fails.
    await h.settings.save("user-0", {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal("100.5"),
      fixedIncomeDay: 10,
      fixedIncomeAuto: true,
    });
    await configure(U, 10, true);
    at("2026-12-10", 7);
    expect(await fixed.registerDueAutoIncomes()).toEqual({ registered: 1 });
    expect(failures).toHaveLength(1);
    expect(await liveIncomes()).toHaveLength(1);
  });
});

describe("overview", () => {
  it("overview sentence is no_income before any income this month", async () => {
    const view = await overview.get(U);
    expect(view.sentence).toEqual({ kind: "no_income" });
    expect(view.hasBudgets).toBe(true);
    expect(view.period).toBe("2026-12");
  });

  it("summarizes budgets, Unassigned and the month's pace", async () => {
    at("2026-12-15", 12);
    await incomes.register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-01" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    const view = await overview.get(U);
    expect(view.budgets.map((b) => [b.name, b.available.toFixed(), b.assigned.toFixed()])).toEqual([
      ["Mercado", "500", "500"],
    ]);
    expect(view.unassigned.available.toFixed()).toBe("500");
    expect(view.sentence).toEqual({ kind: "on_track", monthPct: 48, spentPct: 0 });
  });

  it("overview lists a completed goal until acknowledged", async () => {
    const pot = await createBudgetUseCases(h.deps).create(
      U,
      draft("Emergencia", 50, { kind: "savings" }),
    );
    await h.repos.goals.insert(U, {
      id: "goal-1",
      budgetId: pot.id,
      targetAmount: new Decimal(100),
      status: "active",
      completedAt: null,
      acknowledgedAt: null,
    });
    await incomes.register(U, {
      amount: new Decimal(1000),
      receivedOn: "2026-12-10" as IsoDate,
      note: "",
      mode: "all",
      targetBudgetId: null,
    });
    const view = await overview.get(U);
    expect(view.pending).toEqual([
      {
        kind: "goal_completed",
        goalId: "goal-1",
        budgetName: "Emergencia",
        target: new Decimal(100),
      },
    ]);
    expect(view.pots[0]?.balance.toFixed()).toBe("500");
  });
});
