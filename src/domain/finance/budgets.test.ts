import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  type Budget,
  type BudgetDraft,
  unassignedPercentage,
  validateBudgetDraft,
} from "./budgets.ts";

const budget = (overrides: Partial<Budget>): Budget => ({
  id: "b",
  name: "Mercado",
  kind: "spending",
  percentage: new Decimal(10),
  role: null,
  status: "active",
  sortOrder: 0,
  ...overrides,
});
const draft = (overrides: Partial<BudgetDraft>): BudgetDraft => ({
  name: "Nuevo",
  kind: "spending",
  percentage: new Decimal(10),
  role: null,
  ...overrides,
});
const codes = (d: BudgetDraft, others: Budget[] = []) =>
  validateBudgetDraft(d, others).map((issue) => issue.code);

describe("validateBudgetDraft", () => {
  it("accepts a valid draft", () => {
    expect(codes(draft({}))).toEqual([]);
  });

  it("name_required and name_too_long", () => {
    expect(codes(draft({ name: "   " }))).toEqual(["name_required"]);
    expect(codes(draft({ name: "x".repeat(41) }))).toEqual(["name_too_long"]);
    expect(codes(draft({ name: ` ${"x".repeat(40)} ` }))).toEqual([]);
  });

  it("name_taken is case-insensitive among active budgets", () => {
    expect(codes(draft({ name: " mercado " }), [budget({ name: "Mercado" })])).toEqual([
      "name_taken",
    ]);
  });

  it("percentage_out_of_range and percentage_precision", () => {
    expect(codes(draft({ percentage: new Decimal(-1) }))).toEqual(["percentage_out_of_range"]);
    expect(codes(draft({ percentage: new Decimal(101) }))).toEqual(["percentage_out_of_range"]);
    expect(codes(draft({ percentage: new Decimal("12.345") }))).toEqual(["percentage_precision"]);
    expect(codes(draft({ percentage: new Decimal(0) }))).toEqual([]);
  });

  it("total_over_100 counts only other active budgets", () => {
    // Editing a 50% budget to 60%: the caller passes the *other* budgets only.
    expect(
      codes(draft({ percentage: new Decimal(60) }), [budget({ percentage: new Decimal(40) })]),
    ).toEqual([]);
    expect(
      codes(draft({ percentage: new Decimal(60) }), [budget({ percentage: new Decimal(45) })]),
    ).toEqual(["total_over_100"]);
  });

  it("role_taken and role_requires_spending", () => {
    expect(
      codes(draft({ role: "investment" }), [
        budget({ id: "i", name: "Inversión", role: "investment" }),
      ]),
    ).toEqual(["role_taken"]);
    expect(codes(draft({ kind: "savings", role: "investment" }))).toEqual([
      "role_requires_spending",
    ]);
  });
});

describe("unassignedPercentage", () => {
  it("is 100 minus the active total", () => {
    expect(
      unassignedPercentage([
        budget({ percentage: new Decimal("50") }),
        budget({ percentage: new Decimal("29.5") }),
      ]).toFixed(),
    ).toBe("20.5");
  });
});
