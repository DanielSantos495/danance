import Decimal from "decimal.js";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { distributeIncome } from "./distribution.ts";

const pct = (value: string) => new Decimal(value);
// Allocations hold Decimals; compare them as plain strings for readable failures.
const plain = (allocations: { budgetId: string | null; amount: Decimal }[]) =>
  allocations.map((a) => [a.budgetId, a.amount.toFixed()]);

describe("distributeIncome", () => {
  it("hands leftover units to the largest remainders", () => {
    const result = distributeIncome({
      amount: new Decimal(1_000_001),
      currency: "COP",
      mode: "all",
      budgets: [
        { id: "mercado", percentage: pct("50") },
        { id: "arriendo", percentage: pct("30") },
      ],
      targetBudgetId: null,
    });
    // Exact shares are 500000.5 / 300000.3 / 200000.2; the one missing peso goes to the
    // largest remainder (0.5, Mercado).
    expect(plain(result)).toEqual([
      ["mercado", "500001"],
      ["arriendo", "300000"],
      [null, "200000"],
    ]);
  });

  it("breaks remainder ties in favor of the earlier participant", () => {
    const result = distributeIncome({
      amount: new Decimal(10),
      currency: "COP",
      mode: "all",
      budgets: [
        { id: "a", percentage: pct("25") },
        { id: "b", percentage: pct("25") },
        { id: "c", percentage: pct("50") },
      ],
      targetBudgetId: null,
    });
    expect(plain(result)).toEqual([
      ["a", "3"],
      ["b", "2"],
      ["c", "5"],
    ]);
  });

  it("sends everything to Unassigned when no budgets exist", () => {
    const result = distributeIncome({
      amount: new Decimal(500),
      currency: "COP",
      mode: "all",
      budgets: [],
      targetBudgetId: null,
    });
    expect(plain(result)).toEqual([[null, "500"]]);
  });

  it("single and none modes", () => {
    const base = { amount: new Decimal(700), currency: "COP" as const, budgets: [] };
    expect(plain(distributeIncome({ ...base, mode: "single", targetBudgetId: "x" }))).toEqual([
      ["x", "700"],
    ]);
    expect(plain(distributeIncome({ ...base, mode: "none", targetBudgetId: null }))).toEqual([
      [null, "700"],
    ]);
  });

  it("rounds USD to cents", () => {
    const result = distributeIncome({
      amount: new Decimal("100.00"),
      currency: "USD",
      mode: "all",
      budgets: [
        { id: "a", percentage: pct("33.33") },
        { id: "b", percentage: pct("33.33") },
        { id: "c", percentage: pct("33.33") },
      ],
      targetBudgetId: null,
    });
    expect(plain(result)).toEqual([
      ["a", "33.33"],
      ["b", "33.33"],
      ["c", "33.33"],
      [null, "0.01"],
    ]);
  });

  it("rounds USD leftovers to the largest remainder", () => {
    const result = distributeIncome({
      amount: new Decimal("0.10"),
      currency: "USD",
      mode: "all",
      budgets: [
        { id: "a", percentage: pct("33.33") },
        { id: "b", percentage: pct("33.33") },
        { id: "c", percentage: pct("33.34") },
      ],
      targetBudgetId: null,
    });
    // Exact: 0.033333 / 0.033333 / 0.033334 → floors 0.03 each, one cent left for c.
    expect(plain(result)).toEqual([
      ["a", "0.03"],
      ["b", "0.03"],
      ["c", "0.04"],
    ]);
  });

  // Property-based test: instead of a few hand-picked examples, fast-check generates
  // hundreds of random inputs and checks that invariants hold for all of them. When one
  // fails it "shrinks" the input to the smallest counterexample.
  it("allocations always sum to the income", () => {
    const percentages = fc
      .array(fc.integer({ min: 0, max: 10_000 }), { maxLength: 8 })
      .filter((list) => list.reduce((sum, value) => sum + value, 0) <= 10_000);
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 10n ** 12n }),
        percentages,
        fc.constantFrom("COP" as const, "USD" as const),
        (units, hundredths, currency) => {
          const amount = new Decimal(units.toString()).div(currency === "USD" ? 100 : 1);
          const budgets = hundredths.map((h, i) => ({
            id: `b${i}`,
            percentage: new Decimal(h).div(100),
          }));
          const result = distributeIncome({
            amount,
            currency,
            mode: "all",
            budgets,
            targetBudgetId: null,
          });
          const total = result.reduce((sum, a) => sum.plus(a.amount), new Decimal(0));
          expect(total.eq(amount)).toBe(true);
          const unit = new Decimal(currency === "USD" ? "0.01" : "1");
          for (const allocation of result) {
            expect(allocation.amount.gt(0)).toBe(true);
            const pctOf =
              allocation.budgetId === null
                ? new Decimal(100).minus(
                    budgets.reduce((s, b) => s.plus(b.percentage), new Decimal(0)),
                  )
                : (budgets.find((b) => b.id === allocation.budgetId)?.percentage ?? new Decimal(0));
            const exact = amount.times(pctOf).div(100);
            expect(allocation.amount.minus(exact).abs().lt(unit)).toBe(true);
          }
        },
      ),
    );
  });
});
