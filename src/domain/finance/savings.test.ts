import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  goalProgressPct,
  isGoalReached,
  validateGoalTarget,
  validateWithdrawal,
} from "./savings.ts";

const d = (value: number | string) => new Decimal(value);

describe("savings", () => {
  it("goal reached at exactly the target", () => {
    expect(isGoalReached(d(100), d(100))).toBe(true);
    expect(isGoalReached(d(99), d(100))).toBe(false);
  });

  it("goal target must be above the balance", () => {
    expect(validateGoalTarget(d(100), "COP", d(100))).toBe("not_above_balance");
    expect(validateGoalTarget(d(101), "COP", d(100))).toBeNull();
    expect(validateGoalTarget(d("0.5"), "COP", d(0))).toBe("too_many_decimals");
  });

  it("withdrawal cannot exceed the pot", () => {
    expect(validateWithdrawal(d(101), "COP", d(100))).toBe("exceeds_balance");
    expect(validateWithdrawal(d(100), "COP", d(100))).toBeNull();
    expect(validateWithdrawal(d(0), "COP", d(100))).toBe("not_positive");
  });

  it("goalProgressPct is a floored integer from 0 to 100", () => {
    expect(goalProgressPct(d(1), d(3))).toBe(33);
    expect(goalProgressPct(d(150), d(100))).toBe(100);
    expect(goalProgressPct(d(-5), d(100))).toBe(0);
  });
});
