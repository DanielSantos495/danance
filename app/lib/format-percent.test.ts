import { describe, expect, it } from "vitest";
import { formatPercent } from "./format-percent";

describe("formatPercent", () => {
  it("formatPercent drops trailing zeros and uses a decimal comma", () => {
    expect(formatPercent("12.50")).toBe("12,5");
    expect(formatPercent("33.33")).toBe("33,33");
    expect(formatPercent("100.00")).toBe("100");
    expect(formatPercent("0.00")).toBe("0");
  });

  it("formatPercent keeps the zeros of a whole number without decimals", () => {
    expect(formatPercent("10")).toBe("10");
  });
});
