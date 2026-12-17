import type Decimal from "decimal.js";
import {
  addDays,
  fixedIncomeDate,
  type IsoDate,
  type Period,
  periodOf,
  previousPeriod,
} from "../time/calendar.ts";

/**
 * The user's fixed income settings, or null when none is configured. `since` is the day it
 * was set up (or its day changed, or auto turned on); null for setups older than the field.
 */
export type FixedIncomeConfig = {
  amount: Decimal;
  day: number;
  auto: boolean;
  since: IsoDate | null;
} | null;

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
 * Where the fixed income stands today. `handled` holds the periods that already have a
 * `fixed_income_period` row (registered or skipped); only this month and last month matter.
 *
 * Before this month's due day, last month's income is the one that may still be pending:
 * a salary paid on the 30th keeps its catch-up and its card into the next month.
 */
export function fixedIncomeStatus(input: {
  config: FixedIncomeConfig;
  today: IsoDate;
  localHour: number;
  handled: ReadonlySet<Period>;
}): FixedIncomeStatus {
  const { config, today, handled } = input;
  if (config === null) return { kind: "not_configured" };
  const period = periodOf(today);
  const date = fixedIncomeDate(period, config.day);
  // A due date before the setup was never promised to this config: no card, no auto.
  const coveredBySetup = (due: IsoDate) => config.since === null || due >= config.since;

  // ISO dates compare correctly as strings: "2026-12-09" < "2026-12-10".
  if (today < date) {
    const previous = previousPeriod(period);
    const previousDate = fixedIncomeDate(previous, config.day);
    if (!handled.has(previous) && coveredBySetup(previousDate)) {
      return pending(config.auto, previous, previousDate, today);
    }
    return { kind: "not_due", period, date };
  }
  if (handled.has(period)) return { kind: "handled", period, date };
  // Set up after the due day (maybe already recorded by hand): ask, never register by surprise.
  if (!coveredBySetup(date)) return { kind: "confirm", period, date };
  return pending(config.auto, period, date, today);
}

/** An unhandled due income: the job's to register within the catch-up window, else a card. */
function pending(auto: boolean, period: Period, date: IsoDate, today: IsoDate): FixedIncomeStatus {
  if (auto && today <= addDays(date, AUTO_CATCH_UP_DAYS)) {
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
