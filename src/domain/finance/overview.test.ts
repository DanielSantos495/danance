import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { IsoDate } from "../time/calendar.ts";
import { monthPace, monthSentence } from "./overview.ts";

const today = "2026-11-15" as IsoDate;

describe("monthPace", () => {
  it("computes month and spent percentages as integers", () => {
    expect(monthPace({ today, assigned: new Decimal(1000), spent: new Decimal(333) })).toEqual({
      monthPct: 50,
      spentPct: 33,
    });
  });

  it("spentPct is null when nothing was assigned", () => {
    expect(
      monthPace({ today, assigned: new Decimal(0), spent: new Decimal(10) }).spentPct,
    ).toBeNull();
  });
});

describe("monthSentence", () => {
  it("no_income before any income this month", () => {
    expect(monthSentence(false, { monthPct: 50, spentPct: null })).toEqual({ kind: "no_income" });
  });

  it("on_track up to ten points ahead, ahead beyond", () => {
    expect(monthSentence(true, { monthPct: 50, spentPct: 60 }).kind).toBe("on_track");
    expect(monthSentence(true, { monthPct: 50, spentPct: 61 }).kind).toBe("ahead");
  });

  it("treats a null spentPct as zero", () => {
    expect(monthSentence(true, { monthPct: 50, spentPct: null })).toEqual({
      kind: "on_track",
      monthPct: 50,
      spentPct: 0,
    });
  });
});
