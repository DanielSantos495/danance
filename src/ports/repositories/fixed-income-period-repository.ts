import type { FixedIncomePeriodRow } from "../../domain/finance/fixed-income.ts";
import type { Period } from "../../domain/time/calendar.ts";

export interface FixedIncomePeriodRepository {
  find(userId: string, period: Period): Promise<FixedIncomePeriodRow | null>;
  /** Inserts the period's row; false when it already existed (the idempotency check). */
  insert(userId: string, row: FixedIncomePeriodRow): Promise<boolean>;
  /** Links the income registered for a period. */
  setIncome(userId: string, period: Period, incomeId: string): Promise<void>;
}
