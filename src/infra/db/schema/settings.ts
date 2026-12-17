import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
} from "drizzle-orm/pg-core";
import { SECRET_PROVIDERS } from "../../../domain/secrets/secret-provider.ts";
import { AI_MODELS, BASE_CURRENCIES, THEMES } from "../../../domain/settings/settings.ts";
import { user } from "./auth.ts";
import { inList, instant } from "./columns.ts";

// bytea = raw bytes. node-postgres returns a Buffer; the app uses Uint8Array, so convert here.
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

// CHECK constraints instead of Postgres enums: changing an enum needs ALTER TYPE, while
// a CHECK is dropped and re-added in one plain migration.
export const userSettings = pgTable(
  "user_settings",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    baseCurrency: text("base_currency").notNull(),
    timezone: text("timezone").notNull(),
    // NUMERIC is exact decimal; mode "string" keeps it a string so it never becomes a float.
    fixedIncomeAmount: numeric("fixed_income_amount", { precision: 20, scale: 4 }),
    fixedIncomeDay: smallint("fixed_income_day"),
    fixedIncomeAuto: boolean("fixed_income_auto").notNull().default(false),
    // DATE in "string" mode: "2026-12-10" round-trips as text, no timezone shifts.
    fixedIncomeSince: date("fixed_income_since", { mode: "string" }),
    reviewEveryDays: smallint("review_every_days").notNull().default(14),
    theme: text("theme").notNull(),
    aiModel: text("ai_model").notNull(),
    updatedAt: instant("updated_at").defaultNow().notNull(),
  },
  (t) => [
    check(
      "user_settings_base_currency_check",
      sql`${t.baseCurrency} IN (${inList(BASE_CURRENCIES)})`,
    ),
    check("user_settings_theme_check", sql`${t.theme} IN (${inList(THEMES)})`),
    check("user_settings_ai_model_check", sql`${t.aiModel} IN (${inList(AI_MODELS)})`),
    check("user_settings_fixed_income_amount_check", sql`${t.fixedIncomeAmount} > 0`),
    check("user_settings_fixed_income_day_check", sql`${t.fixedIncomeDay} BETWEEN 1 AND 31`),
    check(
      "user_settings_fixed_income_pair_check",
      sql`(${t.fixedIncomeAmount} IS NULL) = (${t.fixedIncomeDay} IS NULL)`,
    ),
    check("user_settings_review_every_days_check", sql`${t.reviewEveryDays} BETWEEN 1 AND 90`),
  ],
);

export const userSecret = pgTable(
  "user_secret",
  {
    // ON DELETE CASCADE: deleting the user deletes their tokens too, nothing is orphaned.
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    iv: bytea("iv").notNull(),
    authTag: bytea("auth_tag").notNull(),
    keyVersion: smallint("key_version").notNull(),
    last4: text("last4").notNull(),
    updatedAt: instant("updated_at").defaultNow().notNull(),
  },
  (t) => [
    // Composite primary key: one token per user per provider.
    primaryKey({ columns: [t.userId, t.provider] }),
    check("user_secret_provider_check", sql`${t.provider} IN (${inList(SECRET_PROVIDERS)})`),
  ],
);
