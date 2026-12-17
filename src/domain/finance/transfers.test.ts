import Decimal from "decimal.js";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_AMOUNT } from "../money/money.ts";
import type { IsoDate } from "../time/calendar.ts";
import { transferLegs, validateTransfer } from "./transfers.ts";

const d = (value: number | string) => new Decimal(value);
const mercado = { id: "mercado", kind: "spending" as const, active: true };
const unassigned = { id: null, kind: null, active: true };
const pot = { id: "ahorro", kind: "savings" as const, active: true };

describe("validateTransfer", () => {
  it("accepts a spending budget to a pot within the balance", () => {
    expect(validateTransfer({ from: mercado, to: pot, amount: d(100), available: d(100) })).toEqual(
      [],
    );
    expect(
      validateTransfer({ from: unassigned, to: mercado, amount: d(1), available: d(5) }),
    ).toEqual([]);
  });

  it("rejects a pot as source, the same budget, and more than available", () => {
    expect(validateTransfer({ from: pot, to: mercado, amount: d(1), available: d(9) })).toEqual([
      { field: "from", code: "not_a_source" },
    ]);
    expect(validateTransfer({ from: mercado, to: mercado, amount: d(1), available: d(9) })).toEqual(
      [{ field: "to", code: "same_budget" }],
    );
    expect(
      validateTransfer({ from: unassigned, to: unassigned, amount: d(1), available: d(9) }),
    ).toEqual([{ field: "to", code: "same_budget" }]);
    expect(validateTransfer({ from: mercado, to: pot, amount: d(10), available: d(9) })).toEqual([
      { field: "amount", code: "insufficient_funds" },
    ]);
  });

  it("rejects archived budgets on either side", () => {
    expect(
      validateTransfer({
        from: { ...mercado, active: false },
        to: pot,
        amount: d(1),
        available: d(9),
      }),
    ).toEqual([{ field: "from", code: "not_a_source" }]);
    expect(
      validateTransfer({
        from: mercado,
        to: { ...pot, active: false },
        amount: d(1),
        available: d(9),
      }),
    ).toEqual([{ field: "to", code: "not_a_destination" }]);
  });
});

describe("transferLegs", () => {
  const base = {
    groupId: "g",
    outId: "o",
    inId: "i",
    from: "mercado",
    to: null,
    currency: "COP" as const,
    occurredOn: "2026-12-17" as IsoDate,
    note: "",
  };

  it("writes a transfer_out on the source and a transfer_in on the destination", () => {
    const [out, into] = transferLegs({ ...base, amount: d(5) });
    expect([out.type, out.budgetId, out.amount.toFixed(), out.transferGroupId]).toEqual([
      "transfer_out",
      "mercado",
      "-5",
      "g",
    ]);
    expect([into.type, into.budgetId, into.amount.toFixed(), into.transferGroupId]).toEqual([
      "transfer_in",
      null,
      "5",
      "g",
    ]);
  });

  it("transfer legs net to zero", () => {
    // Property-based test: fast-check generates hundreds of amounts, including edge values,
    // and the conservation law must hold for every one of them.
    fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: BigInt(MAX_AMOUNT.toFixed()) }), (units) => {
        const legs = transferLegs({ ...base, amount: d(units.toString()) });
        return legs[0].amount.plus(legs[1].amount).isZero();
      }),
    );
  });
});
