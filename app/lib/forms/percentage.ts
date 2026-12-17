import Decimal from "decimal.js";

// 0–100 with up to two decimals after a comma (es-CO): "12", "12,5", "12,50". A dot is
// refused on purpose: in es-CO "12.5" reads as a thousands separator, so it is ambiguous.
const PERCENTAGE = /^\d{1,3}(?:,\d{1,2})?$/;

/** Parses a typed percentage; range and total checks happen later, in the domain. */
export function parsePercentageInput(text: string): Decimal | "invalid" {
  const trimmed = text.trim();
  if (!PERCENTAGE.test(trimmed)) return "invalid";
  return new Decimal(trimmed.replace(",", "."));
}
