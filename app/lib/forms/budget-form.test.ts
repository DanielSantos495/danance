import { describe, expect, it } from "vitest";
import { parseBudgetForm, parsePercentageInput } from "./budget-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe("parsePercentageInput", () => {
  it("accepts whole numbers and comma decimals", () => {
    expect(parsePercentageInput("12")).not.toBe("invalid");
    expect(parsePercentageInput("12,5").toString()).toBe("12.5");
    expect(parsePercentageInput(" 12,50 ").toString()).toBe("12.5");
    expect(parsePercentageInput("0").toString()).toBe("0");
  });

  it("rejects anything else", () => {
    for (const text of ["", "abc", "12.5", "12,", "-1", "1e2", "12,505"]) {
      expect(parsePercentageInput(text)).toBe("invalid");
    }
  });
});

describe("parseBudgetForm", () => {
  it("parses a spending budget with the investment role", () => {
    const result = parseBudgetForm(
      form({ name: " Inversión ", kind: "spending", percentage: "10", investment: "on" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe(" Inversión ");
      expect(result.value.role).toBe("investment");
      expect(result.value.percentage.toString()).toBe("10");
    }
  });

  it("reports a bad percentage and a missing kind", () => {
    const result = parseBudgetForm(form({ name: "Mercado", percentage: "diez" }));
    expect(result).toEqual({
      ok: false,
      errors: { kind: expect.any(String), percentage: expect.any(String) },
    });
  });
});
