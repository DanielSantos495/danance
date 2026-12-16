import type { UserSettings } from "../../domain/settings/settings.ts";

// Repository pattern: the app asks for domain objects and never sees SQL. Every method takes
// `userId` so one user can never read or change another user's rows (tenant isolation).
export interface UserSettingsRepository {
  find(userId: string): Promise<UserSettings | null>;
  /** Upsert: inserts the row, or replaces it when the user already has one. */
  save(userId: string, settings: UserSettings): Promise<void>;
  /**
   * Every user with automatic fixed income turned on. The one cross-user read in the app,
   * used only by the hourly job; everything it does next is scoped by `userId` again.
   */
  listUsersWithAutoFixedIncome(): Promise<{ userId: string; settings: UserSettings }[]>;
}
