import Decimal from "decimal.js";
import { and, eq, isNotNull } from "drizzle-orm";
import type { UserSettings } from "../../../domain/settings/settings.ts";
import type { UserSettingsRepository } from "../../../ports/repositories/user-settings-repository.ts";
import type { Db } from "../client.ts";
import { userSettings } from "../schema/settings.ts";

function toSettings(row: typeof userSettings.$inferSelect): UserSettings {
  return {
    baseCurrency: row.baseCurrency as UserSettings["baseCurrency"],
    timezone: row.timezone,
    // NUMERIC arrives as a string ("1234567.8912"); Decimal parses it without float loss.
    fixedIncomeAmount: row.fixedIncomeAmount === null ? null : new Decimal(row.fixedIncomeAmount),
    fixedIncomeDay: row.fixedIncomeDay,
    fixedIncomeAuto: row.fixedIncomeAuto,
    fixedIncomeSince: row.fixedIncomeSince as UserSettings["fixedIncomeSince"],
    reviewEveryDays: row.reviewEveryDays,
    theme: row.theme as UserSettings["theme"],
    aiModel: row.aiModel as UserSettings["aiModel"],
  };
}

/** Adapter: implements the repository port with Drizzle + Postgres. */
export function createDrizzleUserSettingsRepository(db: Db): UserSettingsRepository {
  return {
    async find(userId) {
      const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
      return row ? toSettings(row) : null;
    },
    async listUsersWithAutoFixedIncome() {
      const rows = await db
        .select()
        .from(userSettings)
        .where(
          and(eq(userSettings.fixedIncomeAuto, true), isNotNull(userSettings.fixedIncomeAmount)),
        );
      return rows.map((row) => ({ userId: row.userId, settings: toSettings(row) }));
    },
    async save(userId, settings) {
      const values = {
        baseCurrency: settings.baseCurrency,
        timezone: settings.timezone,
        fixedIncomeAmount: settings.fixedIncomeAmount?.toFixed(4) ?? null,
        fixedIncomeDay: settings.fixedIncomeDay,
        fixedIncomeAuto: settings.fixedIncomeAuto,
        fixedIncomeSince: settings.fixedIncomeSince,
        reviewEveryDays: settings.reviewEveryDays,
        theme: settings.theme,
        aiModel: settings.aiModel,
        updatedAt: new Date(),
      };
      // Upsert: INSERT ... ON CONFLICT DO UPDATE is atomic, unlike "select then insert/update",
      // which can race when two requests arrive together.
      await db
        .insert(userSettings)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: userSettings.userId, set: values });
    },
  };
}
