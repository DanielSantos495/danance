import { type BaseCurrency, MINOR_DECIMALS } from "@/domain/money/money";

// One formatter per currency, built once: creating an Intl.NumberFormat is relatively slow.
const formatters = new Map<BaseCurrency, Intl.NumberFormat>();

/**
 * Formats an exact decimal string ("1500000.0000") as es-CO money ("$ 1.500.000").
 * Loaders send money as strings, never as numbers, so it never passes through a float.
 */
export function formatMoney(amount: string, currency: BaseCurrency): string {
  let formatter = formatters.get(currency);
  if (!formatter) {
    const digits = MINOR_DECIMALS[currency];
    formatter = new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(currency, formatter);
  }
  // Intl accepts a numeric *string* and formats it exactly; `Number(amount)` would round
  // anything past 2^53, and amounts here can reach 16 digits.
  return formatter.format(amount as Intl.StringNumericLiteral);
}
