import { sql } from "drizzle-orm";
import { timestamp } from "drizzle-orm/pg-core";

/** A point in time, stored as `timestamptz` (always UTC inside Postgres). */
export const instant = (name: string) => timestamp(name, { withTimezone: true });

// Builds "'a', 'b'" for a CHECK ... IN (...) clause. Values come from our own constants.
export const inList = (values: readonly string[]) =>
  sql.raw(values.map((v) => `'${v}'`).join(", "));
