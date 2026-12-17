import { describe, expect, it } from "vitest";
import { monthSentenceText } from "./month-sentence";

describe("monthSentenceText", () => {
  it("monthSentenceText picks the template per kind", () => {
    expect(monthSentenceText({ kind: "no_income" })).toBe("Aún no registras ingresos este mes.");
    expect(monthSentenceText({ kind: "on_track", monthPct: 50, spentPct: 40 })).toBe(
      "Vas bien: llevas 50% del mes y has gastado 40% de lo asignado.",
    );
    expect(monthSentenceText({ kind: "ahead", monthPct: 30, spentPct: 70 })).toBe(
      "Ojo: llevas 30% del mes y ya gastaste 70% de lo asignado.",
    );
  });
});
