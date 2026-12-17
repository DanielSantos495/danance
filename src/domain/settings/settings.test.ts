import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, validateSettings } from "./settings.ts";

describe("validateSettings", () => {
  it("accepts the defaults", () => expect(validateSettings(DEFAULT_SETTINGS)).toEqual([]));

  // it.each runs the same assertion over a table of [patch, expected issue] rows.
  it.each([
    [
      { fixedIncomeAmount: new Decimal("8000000") },
      { field: "fixedIncomeDay", code: "required_together" },
    ],
    [
      { fixedIncomeAmount: new Decimal("0"), fixedIncomeDay: 15 },
      { field: "fixedIncomeAmount", code: "out_of_range" },
    ],
    [
      { fixedIncomeAmount: new Decimal("1.23456"), fixedIncomeDay: 15 },
      { field: "fixedIncomeAmount", code: "too_many_decimals" },
    ],
    [
      { fixedIncomeAmount: new Decimal("1"), fixedIncomeDay: 32 },
      { field: "fixedIncomeDay", code: "out_of_range" },
    ],
    // NUMERIC(20,4) holds 16 integer digits: 10^16 has 17 and would overflow the column.
    [
      { fixedIncomeAmount: new Decimal("1e16"), fixedIncomeDay: 15 },
      { field: "fixedIncomeAmount", code: "out_of_range" },
    ],
    [{ reviewEveryDays: 0 }, { field: "reviewEveryDays", code: "out_of_range" }],
    [{ timezone: "Mars/Olympus" }, { field: "timezone", code: "invalid" }],
    [{ fixedIncomeAuto: true }, { field: "fixedIncomeAuto", code: "requires_fixed_income" }],
  ])("flags %o", (patch, issue) => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, ...patch })).toContainEqual(issue);
  });

  it("accepts a complete fixed income in whole pesos", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal("1234567"),
      fixedIncomeDay: 31,
      fixedIncomeAuto: true,
    };
    expect(validateSettings(settings)).toEqual([]);
  });

  it("accepts the largest whole amount below the ledger's ceiling", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal("9999999999999999"),
      fixedIncomeDay: 1,
    };
    expect(validateSettings(settings)).toEqual([]);
  });

  // The hourly job registers this amount as an income, so it must pass the same money
  // rules an income does; otherwise the job would fail every hour without telling anyone.
  it("checks the fixed income against the base currency's minor unit", () => {
    const withAmount = (amount: string, baseCurrency: "COP" | "USD") => ({
      ...DEFAULT_SETTINGS,
      baseCurrency,
      fixedIncomeAmount: new Decimal(amount),
      fixedIncomeDay: 15,
    });
    expect(validateSettings(withAmount("1500000.5", "COP"))).toEqual([
      { field: "fixedIncomeAmount", code: "too_many_decimals" },
    ]);
    expect(validateSettings(withAmount("1500.25", "USD"))).toEqual([]);
    expect(validateSettings(withAmount("1500.255", "USD"))).toEqual([
      { field: "fixedIncomeAmount", code: "too_many_decimals" },
    ]);
  });
});
