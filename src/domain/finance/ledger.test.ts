import { describe, expect, it } from "vitest";
import { ENTRY_SIGN, LEDGER_ENTRY_TYPES } from "./ledger.ts";

describe("ledger entry types", () => {
  it("declares all eight spec types with their signs", () => {
    expect(LEDGER_ENTRY_TYPES).toHaveLength(8);
    expect(ENTRY_SIGN).toEqual({
      allocation: 1,
      transfer_in: 1,
      portfolio_return: 1,
      expense: -1,
      transfer_out: -1,
      savings_withdrawal: -1,
      unrecorded_adjustment: -1,
      investment_funding: -1,
    });
  });
});
