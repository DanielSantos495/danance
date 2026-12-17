import type { ReviewItem, ReviewItemStatus } from "../../domain/finance/leftovers.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";

/** The decisions that resolve a card (spec §6.3); `superseded` is only set by a close. */
export type ReviewResolution = Extract<ReviewItemStatus, "moved" | "kept" | "written_off">;

export interface ReviewItemRepository {
  /** Inserts new items, skipping any that already exist; returns how many were inserted. */
  insertMany(userId: string, items: ReviewItem[]): Promise<number>;
  find(userId: string, id: string): Promise<ReviewItem | null>;
  /** Pending items, oldest period first. */
  listPending(userId: string): Promise<ReviewItem[]>;
  /** Resolves a pending item; false when it was not pending (already decided). */
  resolve(userId: string, id: string, status: ReviewResolution, at: Date): Promise<boolean>;
  /** Hides a pending item until `until`; false when it was not pending. */
  snooze(userId: string, id: string, until: IsoDate): Promise<boolean>;
  supersede(userId: string, ids: string[]): Promise<void>;
}
