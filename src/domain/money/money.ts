import Decimal from "decimal.js";

// `as const` tuple: the runtime list and the union type come from one source.
export const BASE_CURRENCIES = ["COP", "USD"] as const;
export type BaseCurrency = (typeof BASE_CURRENCIES)[number];

/**
 * Decimals of each currency's minor unit: COP is counted in whole pesos, USD in cents.
 */
// `Record<K, V>` is an object type with exactly the keys K; adding a currency to
// BASE_CURRENCIES makes this a type error until its minor unit is declared here.
export const MINOR_DECIMALS: Record<BaseCurrency, number> = { COP: 0, USD: 2 };

// NUMERIC(20,4) holds 20 digits, 4 after the point, so at most 16 before it. Anything at or
// above 10^16 would make Postgres throw an overflow, so it is rejected as validation instead.
export const MAX_AMOUNT = new Decimal(10).pow(16);

export type AmountIssue = "not_positive" | "too_many_decimals" | "too_large";

/** Checks a money amount; returns the first problem, or null when it is valid. */
export function validateAmount(amount: Decimal, currency: BaseCurrency): AmountIssue | null {
  if (!amount.isFinite() || amount.lte(0)) return "not_positive";
  // Never round silently: 0,5 COP is a typo, not half a peso to drop.
  if (amount.decimalPlaces() > MINOR_DECIMALS[currency]) return "too_many_decimals";
  if (amount.gte(MAX_AMOUNT)) return "too_large";
  return null;
}
