// Table definitions are re-exported from here (drizzle.config.ts points at this file, and
// the Drizzle client loads it so `db.query.<table>` knows every table).
export * from "./auth.ts";
export * from "./finance.ts";
export * from "./settings.ts";
