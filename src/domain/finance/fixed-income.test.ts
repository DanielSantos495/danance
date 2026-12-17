import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { IsoDate, Period } from "../time/calendar.ts";
import { type FixedIncomeConfig, fixedIncomeStatus, shouldAutoRegister } from "./fixed-income.ts";

const config = (auto: boolean, day = 10, since: string | null = null): FixedIncomeConfig => ({
  amount: new Decimal(1000),
  day,
  auto,
  since: since as IsoDate | null,
});
// Most cases look at December alone, so November counts as handled unless a test says not.
const status = (
  c: FixedIncomeConfig,
  today: string,
  localHour = 12,
  handled: string[] = ["2026-11"],
) =>
  fixedIncomeStatus({
    config: c,
    today: today as IsoDate,
    localHour,
    handled: new Set(handled as Period[]),
  });

describe("fixedIncomeStatus", () => {
  it("not_configured without a config", () => {
    expect(status(null, "2026-12-10")).toEqual({ kind: "not_configured" });
  });

  it("not_due before the day", () => {
    expect(status(config(false), "2026-12-09")).toEqual({
      kind: "not_due",
      period: "2026-12",
      date: "2026-12-10",
    });
  });

  it("handled once the period has a row", () => {
    expect(status(config(true), "2026-12-10", 12, ["2026-11", "2026-12"]).kind).toBe("handled");
  });

  it("auto_pending within the two-day window", () => {
    expect(status(config(true), "2026-12-10").kind).toBe("auto_pending");
    expect(status(config(true), "2026-12-12").kind).toBe("auto_pending");
  });

  it("a missed auto window becomes confirm", () => {
    expect(status(config(true), "2026-12-13").kind).toBe("confirm");
  });

  it("confirm when auto is off", () => {
    expect(status(config(false), "2026-12-10").kind).toBe("confirm");
  });

  it("offers a due date that passed before the setup as a card, never auto", () => {
    // Set up on the 11th for a salary paid on the 10th: it may already be recorded by hand.
    expect(status(config(true, 10, "2026-12-11"), "2026-12-11")).toEqual({
      kind: "confirm",
      period: "2026-12",
      date: "2026-12-10",
    });
    expect(status(config(true, 10, "2026-12-10"), "2026-12-10").kind).toBe("auto_pending");
  });

  it("keeps last month's income pending until this month's due day", () => {
    expect(status(config(false, 30), "2026-12-02", 12, [])).toEqual({
      kind: "confirm",
      period: "2026-11",
      date: "2026-11-30",
    });
    expect(status(config(false, 30), "2026-12-30", 12, [])).toMatchObject({ period: "2026-12" });
  });

  it("catches up last month's auto income across the month boundary", () => {
    expect(status(config(true, 30), "2026-12-01", 12, [])).toEqual({
      kind: "auto_pending",
      period: "2026-11",
      date: "2026-11-30",
    });
    expect(status(config(true, 30), "2026-12-03", 12, []).kind).toBe("confirm");
  });

  it("ignores last month once handled or before the setup", () => {
    expect(status(config(false, 30), "2026-12-02", 12, ["2026-11"]).kind).toBe("not_due");
    expect(status(config(false, 30, "2026-12-01"), "2026-12-02", 12, []).kind).toBe("not_due");
  });

  it("clamps day 31 in February", () => {
    expect(status(config(false, 31), "2027-02-28")).toEqual({
      kind: "confirm",
      period: "2027-02",
      date: "2027-02-28",
    });
  });
});

describe("shouldAutoRegister", () => {
  it("auto waits until 06:00 on the due day", () => {
    const today = "2026-12-10" as IsoDate;
    const s = status(config(true), today);
    expect(shouldAutoRegister(s, today, 5)).toBe(false);
    expect(shouldAutoRegister(s, today, 6)).toBe(true);
  });

  it("registers at any hour on catch-up days", () => {
    const today = "2026-12-11" as IsoDate;
    expect(shouldAutoRegister(status(config(true), today), today, 0)).toBe(true);
  });

  it("never registers outside auto_pending", () => {
    const today = "2026-12-13" as IsoDate;
    expect(shouldAutoRegister(status(config(true), today), today, 12)).toBe(false);
  });
});
