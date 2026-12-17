import type { Period } from "../../domain/time/calendar.ts";

export interface MonthCloseRepository {
  /** Records that `period` was closed; false when it already was (the idempotency check). */
  insert(userId: string, period: Period): Promise<boolean>;
  /** The most recent closed months, newest first. */
  listRecent(userId: string, limit: number): Promise<Period[]>;
}
