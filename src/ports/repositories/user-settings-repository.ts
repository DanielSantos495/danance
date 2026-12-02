import type { UserSettings } from "../../domain/settings/settings.ts";

// Repository pattern: the app asks for domain objects and never sees SQL. Every method takes
// `userId` so one user can never read or change another user's rows (tenant isolation).
export interface UserSettingsRepository {
  find(userId: string): Promise<UserSettings | null>;
  /** Upsert: inserts the row, or replaces it when the user already has one. */
  save(userId: string, settings: UserSettings): Promise<void>;
}
