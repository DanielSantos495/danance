import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { MAX_AMOUNT, MINOR_DECIMALS, validateAmount } from "./money.ts";

describe("money", () => {
  it("uses whole pesos and cents", () => {
    expect(MINOR_DECIMALS).toEqual({ COP: 0, USD: 2 });
  });

  it("rejects fractions of the minor unit", () => {
    expect(validateAmount(new Decimal("0.5"), "COP")).toBe("too_many_decimals");
    expect(validateAmount(new Decimal("10.25"), "USD")).toBeNull();
    expect(validateAmount(new Decimal("10.255"), "USD")).toBe("too_many_decimals");
  });

  it("rejects zero, negative and oversized amounts", () => {
    expect(validateAmount(new Decimal(0), "COP")).toBe("not_positive");
    expect(validateAmount(new Decimal(-1), "COP")).toBe("not_positive");
    expect(validateAmount(MAX_AMOUNT, "COP")).toBe("too_large");
    expect(validateAmount(MAX_AMOUNT.minus(1), "COP")).toBeNull();
  });
});
