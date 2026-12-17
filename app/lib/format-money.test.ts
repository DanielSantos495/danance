import { describe, expect, it } from "vitest";
import { formatMoney } from "./format-money";

// Node's ICU puts a no-break space (U+00A0) between the symbol and the digits.
const NBSP = " ";

describe("formatMoney", () => {
  it("formats COP in whole pesos with es-CO grouping", () => {
    expect(formatMoney("1500000", "COP")).toBe(`$${NBSP}1.500.000`);
    expect(formatMoney("1500000.0000", "COP")).toBe(`$${NBSP}1.500.000`);
  });

  it("formats negatives and USD cents", () => {
    expect(formatMoney("-99999", "COP")).toBe(`-$${NBSP}99.999`);
    expect(formatMoney("1234.5", "USD")).toBe(`US$${NBSP}1.234,50`);
  });

  it("never loses precision on huge amounts", () => {
    expect(formatMoney("9999999999999999", "COP")).toBe(`$${NBSP}9.999.999.999.999.999`);
  });
});
