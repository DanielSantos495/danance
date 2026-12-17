import Decimal from "decimal.js";
import { addDays, type IsoDate, type Period } from "../time/calendar.ts";

/**
 * Lifecycle of a leftover review card (spec §5.2, §6.3). `superseded` is added by this
 * phase: a newer month's close replaced the card, because its amount covers this one.
 */
export const REVIEW_ITEM_STATUSES = [
  "pending",
  "moved",
  "kept",
  "written_off",
  "superseded",
] as const;
export type ReviewItemStatus = (typeof REVIEW_ITEM_STATUSES)[number];

/** One "te sobraron X en Y" card: the leftover a budget carried out of `period`. */
export type ReviewItem = {
  id: string;
  /** null = Sin asignar. */
  budgetId: string | null;
  period: Period;
  /** Frozen at close time; actions are capped by the budget's current balance instead. */
  amount: Decimal;
  status: ReviewItemStatus;
  /** Snoozed until this local date; null means visible now. */
  nextRemindOn: IsoDate | null;
  resolvedAt: Date | null;
};

/** Spec §9.3: `max(0, balance at the end of the previous month)`. */
export function carriedLeftover(balanceAtPreviousMonthEnd: Decimal): Decimal {
  return Decimal.max(0, balanceAtPreviousMonthEnd);
}

/**
 * The part of today's balance that came from earlier months, for the "Incluye X sobrantes"
 * tag. Money moved or spent since then shrinks it, so the tag never exceeds what is left.
 */
export function leftoverTag(carried: Decimal, available: Decimal): Decimal {
  return Decimal.max(0, Decimal.min(carried, available));
}

export type ClosePlan = {
  create: { budgetId: string | null; amount: Decimal }[];
  supersede: string[];
};

/**
 * Decides what closing a month writes: one item per reviewable budget with a positive
 * carried balance, and every older pending item superseded (at most one card per budget).
 */
// A pure "planner": the use case reads the data, this function decides, and the use case
// writes the result. Keeping decisions free of I/O makes them trivial to unit test.
export function planClose(input: {
  reviewable: (string | null)[];
  balancesAtEnd: Map<string | null, Decimal>;
  pendingOlder: ReviewItem[];
}): ClosePlan {
  const create = input.reviewable.flatMap((budgetId) => {
    const amount = carriedLeftover(input.balancesAtEnd.get(budgetId) ?? new Decimal(0));
    return amount.gt(0) ? [{ budgetId, amount }] : [];
  });
  return { create, supersede: input.pendingOlder.map((item) => item.id) };
}

/**
 * Whether a card shows on the dashboard: pending, not snoozed past today, and its budget
 * is still active and has money left to decide about.
 */
export function isReviewVisible(
  item: ReviewItem,
  input: { today: IsoDate; available: Decimal; budgetActive: boolean },
): boolean {
  if (item.status !== "pending") return false;
  // ISO dates compare correctly as strings: "2026-12-05" < "2026-12-06".
  if (item.nextRemindOn !== null && item.nextRemindOn > input.today) return false;
  return input.budgetActive && input.available.gt(0);
}

/** The "Después" button: hide the card for the user's `review_every_days` setting. */
export function snoozeUntil(today: IsoDate, everyDays: number): IsoDate {
  return addDays(today, everyDays);
}

/**
 * "En promedio se te escapan X al mes": the unrecorded total over the closed months it
 * covers, rounded to the currency's minor unit. null when there is nothing to say.
 */
export function unrecordedAverage(
  total: Decimal,
  closedMonths: number,
  minorDecimals: number,
): Decimal | null {
  if (closedMonths === 0 || total.isZero()) return null;
  return total.div(closedMonths).toDecimalPlaces(minorDecimals, Decimal.ROUND_HALF_UP);
}
