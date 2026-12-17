import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { IsoDate, Period } from "../time/calendar.ts";
import {
  carriedLeftover,
  isReviewVisible,
  leftoverTag,
  planClose,
  type ReviewItem,
  snoozeUntil,
  unrecordedAverage,
} from "./leftovers.ts";

const d = (value: number | string) => new Decimal(value);
const day = (text: string) => text as IsoDate;

const item = (overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id: "item-1",
  budgetId: "mercado",
  period: "2026-11" as Period,
  amount: d(250_000),
  status: "pending",
  nextRemindOn: null,
  resolvedAt: null,
  ...overrides,
});

describe("carriedLeftover", () => {
  it("is never negative", () => {
    expect(carriedLeftover(d(-80_000)).toFixed()).toBe("0");
    expect(carriedLeftover(d(0)).toFixed()).toBe("0");
    expect(carriedLeftover(d(250_000)).toFixed()).toBe("250000");
  });
});

describe("leftoverTag", () => {
  it("is capped by the current balance", () => {
    expect(leftoverTag(d(250_000), d(400_000)).toFixed()).toBe("250000");
    expect(leftoverTag(d(250_000), d(100_000)).toFixed()).toBe("100000");
    expect(leftoverTag(d(250_000), d(-5)).toFixed()).toBe("0");
  });
});

describe("planClose", () => {
  it("creates items only for positive carried balances", () => {
    const plan = planClose({
      reviewable: ["mercado", "ocio", "transporte", null],
      balancesAtEnd: new Map<string | null, Decimal>([
        ["mercado", d(250_000)],
        ["ocio", d(-30_000)],
        ["ahorro", d(900_000)],
        [null, d(10)],
      ]),
      pendingOlder: [],
    });
    // "transporte" has no entries at all; "ahorro" is a pot, so it is not reviewable.
    expect(plan.create.map((c) => [c.budgetId, c.amount.toFixed()])).toEqual([
      ["mercado", "250000"],
      [null, "10"],
    ]);
  });

  it("supersedes every older pending item", () => {
    const plan = planClose({
      reviewable: ["mercado"],
      balancesAtEnd: new Map(),
      pendingOlder: [item({ id: "a" }), item({ id: "b", budgetId: null })],
    });
    expect(plan.create).toEqual([]);
    expect(plan.supersede).toEqual(["a", "b"]);
  });
});

describe("isReviewVisible", () => {
  const visible = { today: day("2026-12-05"), available: d(100), budgetActive: true };

  it("shows a pending item with money", () => {
    expect(isReviewVisible(item(), visible)).toBe(true);
  });

  it("hides snoozed, empty and archived items", () => {
    expect(isReviewVisible(item({ nextRemindOn: day("2026-12-06") }), visible)).toBe(false);
    expect(isReviewVisible(item({ nextRemindOn: day("2026-12-05") }), visible)).toBe(true);
    expect(isReviewVisible(item(), { ...visible, available: d(0) })).toBe(false);
    expect(isReviewVisible(item(), { ...visible, budgetActive: false })).toBe(false);
    expect(isReviewVisible(item({ status: "kept" }), visible)).toBe(false);
  });
});

describe("snoozeUntil", () => {
  it("adds the setting's days", () => {
    expect(snoozeUntil(day("2026-12-20"), 14)).toBe("2027-01-03");
  });
});

describe("unrecordedAverage", () => {
  it("rounds to the minor unit", () => {
    expect(unrecordedAverage(d(100_001), 2, 0)?.toFixed()).toBe("50001");
    expect(unrecordedAverage(d("10.01"), 3, 2)?.toFixed()).toBe("3.34");
  });

  it("is null without closed months or without adjustments", () => {
    expect(unrecordedAverage(d(100), 0, 0)).toBeNull();
    expect(unrecordedAverage(d(0), 3, 0)).toBeNull();
  });
});
