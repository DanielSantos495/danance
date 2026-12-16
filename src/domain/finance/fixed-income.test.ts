import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { IsoDate } from "../time/calendar.ts";
import { type FixedIncomeConfig, fixedIncomeStatus, shouldAutoRegister } from "./fixed-income.ts";

const config = (auto: boolean, day = 10): FixedIncomeConfig => ({
  amount: new Decimal(1000),
  day,
  auto,
});
const status = (c: FixedIncomeConfig, today: string, localHour = 12, handled = false) =>
  fixedIncomeStatus({ config: c, today: today as IsoDate, localHour, handled });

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
    expect(status(config(true), "2026-12-10", 12, true).kind).toBe("handled");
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
