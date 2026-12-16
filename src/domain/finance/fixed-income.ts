import type Decimal from "decimal.js";
import { addDays, fixedIncomeDate, type IsoDate, type Period, periodOf } from "../time/calendar.ts";

/** The user's fixed income settings, or null when none is configured. */
export type FixedIncomeConfig = { amount: Decimal; day: number; auto: boolean } | null;

/** What happened to a month's fixed income; one row per user and month, never two. */
export const FIXED_INCOME_PERIOD_STATUSES = ["registered", "skipped"] as const;
export type FixedIncomePeriodStatus = (typeof FIXED_INCOME_PERIOD_STATUSES)[number];
export type FixedIncomePeriodRow = {
  period: Period;
  status: FixedIncomePeriodStatus;
  incomeId: string | null;
};

/** How many days after the due day the hourly job keeps trying before falling back to a card. */
export const AUTO_CATCH_UP_DAYS = 2;
/** Local hour from which the due day's income is registered automatically. */
export const AUTO_START_HOUR = 6;

// Discriminated union on `kind`: callers `switch` on it and TypeScript knows which
// fields exist in each branch (`period` and `date` exist on all but "not_configured").
export type FixedIncomeStatus =
  | { kind: "not_configured" }
  | {
      kind: "not_due" | "handled" | "auto_pending" | "confirm";
      period: Period;
      date: IsoDate;
    };

/**
 * Where this month's fixed income stands. `handled` says whether the period already has a
 * `fixed_income_period` row (registered or skipped).
 */
export function fixedIncomeStatus(input: {
  config: FixedIncomeConfig;
  today: IsoDate;
  localHour: number;
  handled: boolean;
}): FixedIncomeStatus {
  const { config, today, handled } = input;
  if (config === null) return { kind: "not_configured" };
  const period = periodOf(today);
  const date = fixedIncomeDate(period, config.day);
  // ISO dates compare correctly as strings: "2026-12-09" < "2026-12-10".
  if (today < date) return { kind: "not_due", period, date };
  if (handled) return { kind: "handled", period, date };
  if (config.auto && today <= addDays(date, AUTO_CATCH_UP_DAYS)) {
    return { kind: "auto_pending", period, date };
  }
  return { kind: "confirm", period, date };
}

/** True when the hourly job should register the income now. */
export function shouldAutoRegister(
  status: FixedIncomeStatus,
  today: IsoDate,
  localHour: number,
): boolean {
  if (status.kind !== "auto_pending") return false;
  return today > status.date || localHour >= AUTO_START_HOUR;
}
