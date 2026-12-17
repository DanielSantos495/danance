import { describe, expect, it } from "vitest";
import { parseWithdrawalForm } from "./withdrawal-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const POT = "0196f3d2-1111-7000-8000-000000000001";
const DEST = "0196f3d2-1111-7000-8000-000000000002";

describe("parseWithdrawalForm", () => {
  it("parses a withdrawal to a destination", () => {
    const result = parseWithdrawalForm(
      form({
        budgetId: POT,
        amount: "250.000",
        occurredOn: "2026-12-10",
        note: "",
        destinationBudgetId: DEST,
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      value: { budgetId: POT, occurredOn: "2026-12-10", destinationBudgetId: DEST },
    });
  });

  it("treats an empty destination as none", () => {
    const result = parseWithdrawalForm(
      form({ budgetId: POT, amount: "1", occurredOn: "2026-12-10", destinationBudgetId: "" }),
    );
    expect(result.ok && result.value.destinationBudgetId).toBeNull();
  });

  it("rejects an impossible date and a bad amount", () => {
    const result = parseWithdrawalForm(
      form({ budgetId: POT, amount: "x", occurredOn: "2026-02-30" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["amount", "occurredOn"]);
  });
});
