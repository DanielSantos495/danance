import { describe, expect, it } from "vitest";
import { es } from "~/i18n/es";
import { parseTransferForm } from "./transfer-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const A = "0196f3d2-1111-7000-8000-000000000001";
const B = "0196f3d2-1111-7000-8000-000000000002";
const valid = { fromBudgetId: A, toBudgetId: B, amount: "50.000", occurredOn: "2026-12-10" };

describe("parseTransferForm", () => {
  it("parses a transfer between two budgets", () => {
    const result = parseTransferForm(form(valid));
    expect(result).toMatchObject({
      ok: true,
      value: { fromBudgetId: A, toBudgetId: B, occurredOn: "2026-12-10", note: "" },
    });
    if (result.ok) expect(result.value.amount.toFixed()).toBe("50000");
  });

  it("maps sin-asignar to null", () => {
    const result = parseTransferForm(form({ ...valid, fromBudgetId: "sin-asignar" }));
    expect(result).toMatchObject({ ok: true, value: { fromBudgetId: null } });
  });

  it("rejects the same source and destination", () => {
    const result = parseTransferForm(
      form({ ...valid, fromBudgetId: "sin-asignar", toBudgetId: "sin-asignar" }),
    );
    expect(result).toEqual({ ok: false, errors: { toBudgetId: es.finance.errors.same_budget } });
  });

  it("requires an amount", () => {
    const result = parseTransferForm(form({ ...valid, amount: "" }));
    expect(result).toMatchObject({ ok: false, errors: { amount: es.finance.form.required } });
  });
});
