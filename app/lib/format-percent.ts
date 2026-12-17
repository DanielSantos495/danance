/**
 * Formats a stored percentage ("12.50") the es-CO way ("12,5").
 *
 * Lives outside `finance.server.ts` because components render it: a `.server` module may
 * only be used by loaders and actions, which React Router strips from the browser bundle.
 */
export function formatPercent(value: string): string {
  // Only zeros AFTER the decimal point are noise: "10" must stay "10", not become "1".
  if (!value.includes(".")) return value;
  return value.replace(/0+$/, "").replace(/\.$/, "").replace(".", ",");
}
