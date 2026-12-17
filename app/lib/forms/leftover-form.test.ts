import { describe, expect, it } from "vitest";
import { leftoverCardOf, parseLeftoverForm } from "./leftover-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const ITEM = "0196f3d2-1111-7000-8000-000000000001";
const DEST = "0196f3d2-1111-7000-8000-000000000002";

describe("parseLeftoverForm", () => {
  it("parses a move with a localized amount", () => {
    const result = parseLeftoverForm(
      form({ intent: "move", itemId: ITEM, toBudgetId: DEST, amount: "250.000", note: "" }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok || result.value.intent !== "move") throw new Error("expected a move");
    expect(result.value.toBudgetId).toBe(DEST);
    expect(result.value.amount.toFixed()).toBe("250000");
  });

  it("maps sin-asignar to null", () => {
    const result = parseLeftoverForm(
      form({ intent: "move", itemId: ITEM, toBudgetId: "sin-asignar", amount: "1" }),
    );
    expect(result).toMatchObject({ ok: true, value: { toBudgetId: null } });
  });

  it("requires a destination to move", () => {
    const result = parseLeftoverForm(
      form({ intent: "move", itemId: ITEM, toBudgetId: "", amount: "1" }),
    );
    expect(result).toMatchObject({ ok: false, errors: { toBudgetId: expect.any(String) } });
  });

  it("requires an amount to write off", () => {
    const result = parseLeftoverForm(form({ intent: "write-off", itemId: ITEM, amount: "" }));
    expect(result).toMatchObject({ ok: false, errors: { amount: expect.any(String) } });
  });

  it("needs only the item for keep and snooze", () => {
    expect(parseLeftoverForm(form({ intent: "snooze", itemId: ITEM }))).toEqual({
      ok: true,
      value: { intent: "snooze", itemId: ITEM },
    });
    expect(parseLeftoverForm(form({ intent: "keep", itemId: ITEM }))).toEqual({
      ok: true,
      value: { intent: "keep", itemId: ITEM },
    });
  });

  it("names the card even when the amount is invalid", () => {
    const data = form({ intent: "write-off", itemId: ITEM, amount: "abc" });
    expect(parseLeftoverForm(data).ok).toBe(false);
    // The dashboard shows the error on this card only, so it needs the id despite the failure.
    expect(leftoverCardOf(data)).toBe(ITEM);
    expect(leftoverCardOf(form({ intent: "keep" }))).toBeUndefined();
  });
});
