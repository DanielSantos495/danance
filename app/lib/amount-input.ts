import Decimal from "decimal.js";

// Discriminated union: `kind` tells TypeScript which shape this is, so after
// `if (parsed.kind === "amount")` it knows `value` exists.
export type ParsedAmount =
  | { kind: "empty" }
  | { kind: "amount"; value: Decimal }
  | { kind: "invalid" };

// es-CO writes 8.000.000,50: "." groups thousands and "," starts the decimals. Either the
// digits are grouped properly in threes, or they carry no dots at all.
const AMOUNT_PATTERN = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;

/**
 * Parses what a person typed in an es-CO money field. Never throws: a bad value is
 * `{ kind: "invalid" }` so the form can show an error instead of crashing the action.
 */
export function parseLocalizedAmount(input: string): ParsedAmount {
  const text = input.trim();
  if (text === "") return { kind: "empty" };
  if (!AMOUNT_PATTERN.test(text)) return { kind: "invalid" };
  // Decimal (not Number): money must never pass through binary floating point.
  const value = new Decimal(text.replaceAll(".", "").replace(",", "."));
  // Settings amounts are strictly positive; zero is rejected here, not silently saved.
  return value.gt(0) ? { kind: "amount", value } : { kind: "invalid" };
}

/** Formats an amount for a text input: es-CO grouping, no symbol, no trailing zeros. */
export function formatAmountForInput(value: Decimal | null): string {
  if (value === null) return "";
  // toFixed() never uses exponent notation (toString() can for huge or tiny values), and
  // Decimal already drops trailing zeros, so 8000000.0000 becomes "8000000".
  const [integer = "0", fraction] = value.toFixed().split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction ? `${grouped},${fraction}` : grouped;
}
