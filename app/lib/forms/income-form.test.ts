import { describe, expect, it } from "vitest";
import { parseIncomeForm } from "./income-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const ID = "0196f3d2-1111-7000-8000-000000000001";

describe("parseIncomeForm", () => {
  it("parses an es-CO amount in mode all", () => {
    const result = parseIncomeForm(
      form({ amount: "1.000.001", receivedOn: "2026-12-10", note: "nómina", mode: "all" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.amount.toString()).toBe("1000001");
      expect(result.value.targetBudgetId).toBeNull();
    }
  });

  it("mode single without a budget is an error", () => {
    const result = parseIncomeForm(
      form({ amount: "100", receivedOn: "2026-12-10", mode: "single", targetBudgetId: "" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["targetBudgetId"]);
  });

  it("ignores a target outside mode single", () => {
    const result = parseIncomeForm(
      form({ amount: "100", receivedOn: "2026-12-10", mode: "none", targetBudgetId: ID }),
    );
    expect(result.ok && result.value.targetBudgetId).toBeNull();
  });

  it("an empty date is an error", () => {
    const result = parseIncomeForm(form({ amount: "100", receivedOn: "", mode: "all" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["receivedOn"]);
  });
});
