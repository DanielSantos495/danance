import { describe, expect, it } from "vitest";
import {
  addDays,
  daysInPeriod,
  fixedIncomeDate,
  type IsoDate,
  localHourIn,
  nextPeriod,
  type Period,
  parseIsoDate,
  parsePeriod,
  periodOf,
  periodRange,
  previousPeriod,
  todayIn,
} from "./calendar.ts";

const p = (text: string) => parsePeriod(text) as Period;
const d = (text: string) => parseIsoDate(text) as IsoDate;

describe("calendar", () => {
  it("todayIn uses the user's timezone", () => {
    expect(todayIn("America/Bogota", new Date("2026-12-01T03:00:00Z"))).toBe("2026-11-30");
    expect(todayIn("UTC", new Date("2026-12-01T03:00:00Z"))).toBe("2026-12-01");
  });

  it("localHourIn returns the hour in the user's timezone", () => {
    expect(localHourIn("America/Bogota", new Date("2026-12-01T11:30:00Z"))).toBe(6);
    expect(localHourIn("America/Bogota", new Date("2026-12-01T05:00:00Z"))).toBe(0);
  });

  it("fixedIncomeDate clamps to the last day", () => {
    expect(fixedIncomeDate(p("2027-02"), 31)).toBe("2027-02-28");
    expect(fixedIncomeDate(p("2028-02"), 31)).toBe("2028-02-29");
    expect(fixedIncomeDate(p("2026-12"), 15)).toBe("2026-12-15");
  });

  it("periodRange covers the whole month", () => {
    expect(periodRange(p("2026-11"))).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("nextPeriod crosses the year", () => {
    expect(nextPeriod(p("2026-12"))).toBe("2027-01");
    expect(nextPeriod(p("2026-09"))).toBe("2026-10");
  });

  it("previousPeriod crosses the year", () => {
    expect(previousPeriod(p("2027-01"))).toBe("2026-12");
  });

  it("parseIsoDate rejects impossible dates", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("2026-1-01")).toBeNull();
    expect(parseIsoDate("2028-02-29")).toBe("2028-02-29");
  });

  it("parsePeriod accepts only YYYY-MM", () => {
    expect(parsePeriod("2026-12")).toBe("2026-12");
    expect(parsePeriod("2026-00")).toBeNull();
    expect(parsePeriod("2026-12-01")).toBeNull();
  });

  it("periodOf, daysInPeriod and addDays work on calendar fields", () => {
    expect(periodOf(d("2026-12-31"))).toBe("2026-12");
    expect(daysInPeriod(p("2028-02"))).toBe(29);
    expect(addDays(d("2026-12-31"), 1)).toBe("2027-01-01");
    expect(addDays(d("2027-03-01"), -1)).toBe("2027-02-28");
  });
});
