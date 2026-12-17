import type Decimal from "decimal.js";
import type { Income } from "../../domain/finance/income.ts";
import type { IsoDate, Period } from "../../domain/time/calendar.ts";

export interface IncomeRepository {
  insert(userId: string, income: Income): Promise<void>;
  find(userId: string, id: string): Promise<Income | null>;
  /** Sets `voidedAt`/`voidReason` on a not-yet-voided income; false if nothing changed. */
  markVoided(userId: string, id: string, reason: string | null, at: Date): Promise<boolean>;
  /** Incomes received in [from, to], voided ones included, newest first. */
  listBetween(userId: string, from: IsoDate, to: IsoDate): Promise<Income[]>;
  /** Non-voided totals per month in [fromPeriod, toPeriod]; months without incomes are omitted. */
  monthlyTotals(
    userId: string,
    fromPeriod: Period,
    toPeriod: Period,
  ): Promise<{ period: Period; total: Decimal }[]>;
}
