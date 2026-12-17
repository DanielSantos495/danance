import type Decimal from "decimal.js";
import { daysInPeriod, type IsoDate, periodOf } from "../time/calendar.ts";

export type MonthPace = { monthPct: number; spentPct: number | null };

/**
 * How far into the month we are vs. how much of this month's assigned money was spent.
 * `assigned` and `spent` cover spending budgets plus Unassigned; pots are left out, because
 * saving is not spending.
 */
export function monthPace(input: { today: IsoDate; assigned: Decimal; spent: Decimal }): MonthPace {
  const day = Number(input.today.slice(8, 10));
  const monthPct = Math.floor((day / daysInPeriod(periodOf(input.today))) * 100);
  const spentPct = input.assigned.lte(0)
    ? null
    : input.spent.div(input.assigned).times(100).floor().toNumber();
  return { monthPct, spentPct };
}

export type MonthSentence =
  | { kind: "no_income" }
  | { kind: "on_track" | "ahead"; monthPct: number; spentPct: number };

/** Spending more than this many points ahead of the calendar flips the sentence to "Ojo". */
export const AHEAD_MARGIN = 10;

/** Picks the dashboard's one-sentence summary of the month. */
export function monthSentence(hasIncomeThisMonth: boolean, pace: MonthPace): MonthSentence {
  if (!hasIncomeThisMonth) return { kind: "no_income" };
  const spentPct = pace.spentPct ?? 0;
  const kind = spentPct > pace.monthPct + AHEAD_MARGIN ? "ahead" : "on_track";
  return { kind, monthPct: pace.monthPct, spentPct };
}
