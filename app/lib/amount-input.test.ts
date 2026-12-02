import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { formatAmountForInput, parseLocalizedAmount } from "./amount-input";

describe("parseLocalizedAmount", () => {
  it.each([
    ["8.000.000", "8000000"],
    ["1.234,5", "1234.5"],
    ["950000", "950000"],
    ["0,25", "0.25"],
  ])("parses %s", (input, expected) => {
    const parsed = parseLocalizedAmount(input);
    expect(parsed.kind === "amount" && parsed.value.toString()).toBe(expected);
  });

  it.each(["1.2.3,4,5", "-5", "12abc", "0", "1,234.5", "1..000"])("rejects %s", (input) => {
    expect(parseLocalizedAmount(input).kind).toBe("invalid");
  });

  it("treats blank as empty", () => {
    expect(parseLocalizedAmount("  ").kind).toBe("empty");
  });
});

describe("formatAmountForInput", () => {
  it("formats for the input", () => {
    expect(formatAmountForInput(new Decimal("8000000.0000"))).toBe("8.000.000");
    expect(formatAmountForInput(new Decimal("1234.5"))).toBe("1.234,5");
    expect(formatAmountForInput(null)).toBe("");
  });

  it("round-trips through the parser", () => {
    const parsed = parseLocalizedAmount(formatAmountForInput(new Decimal("1234567.25")));
    expect(parsed.kind === "amount" && parsed.value.toString()).toBe("1234567.25");
  });
});
