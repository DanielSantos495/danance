import type { UserSettings } from "../../src/domain/settings/settings.ts";
import type { UserSettingsRepository } from "../../src/ports/repositories/user-settings-repository.ts";

/** Fake: a working in-memory repository (a Map keyed by user), not a call-recording mock. */
export function createInMemoryUserSettingsRepository(): UserSettingsRepository {
  const rows = new Map<string, UserSettings>();
  return {
    async find(userId) {
      const row = rows.get(userId);
      return row ? { ...row } : null;
    },
    async save(userId, settings) {
      rows.set(userId, { ...settings });
    },
    async listUsersWithAutoFixedIncome() {
      return [...rows.entries()]
        .filter(([, s]) => s.fixedIncomeAuto && s.fixedIncomeAmount !== null)
        .map(([userId, settings]) => ({ userId, settings: { ...settings } }));
    },
  };
}
