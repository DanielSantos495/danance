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
      { field: "fixedIncomeAmount", code: "invalid" },
    ],
    [
      { fixedIncomeAmount: new Decimal("1"), fixedIncomeDay: 32 },
      { field: "fixedIncomeDay", code: "out_of_range" },
    ],
    [{ reviewEveryDays: 0 }, { field: "reviewEveryDays", code: "out_of_range" }],
    [{ timezone: "Mars/Olympus" }, { field: "timezone", code: "invalid" }],
    [{ fixedIncomeAuto: true }, { field: "fixedIncomeAuto", code: "requires_fixed_income" }],
  ])("flags %o", (patch, issue) => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, ...patch })).toContainEqual(issue);
  });

  it("accepts a complete fixed income with 4 decimals", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal("1234567.8912"),
      fixedIncomeDay: 31,
      fixedIncomeAuto: true,
    };
    expect(validateSettings(settings)).toEqual([]);
  });
});
