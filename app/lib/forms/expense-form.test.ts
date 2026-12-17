import { describe, expect, it } from "vitest";
import { parseExpenseForm } from "./expense-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const ID = "0196f3d2-1111-7000-8000-000000000001";

describe("parseExpenseForm", () => {
  it("parses an expense on a budget", () => {
    const result = parseExpenseForm(
      form({ amount: "600.000", spentOn: "2026-12-10", budgetId: ID, note: "" }),
    );
    expect(result).toMatchObject({ ok: true, value: { budgetId: ID, spentOn: "2026-12-10" } });
    expect(result.ok && result.value.amount.toString()).toBe("600000");
  });

  it("an empty budget means Unassigned", () => {
    const result = parseExpenseForm(form({ amount: "1", spentOn: "2026-12-10", budgetId: "" }));
    expect(result.ok && result.value.budgetId).toBeNull();
  });

  it("an empty date is an error", () => {
    const result = parseExpenseForm(form({ amount: "1", spentOn: "", budgetId: "" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["spentOn"]);
  });
});
