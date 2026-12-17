import type Decimal from "decimal.js";
import type { BudgetMonth, LedgerEntry, LedgerEntryType } from "../../domain/finance/ledger.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";

/** Filters for `list`. Omitted fields don't filter; `budgetId: null` means Unassigned. */
export type LedgerFilter = {
  from?: IsoDate;
  to?: IsoDate;
  types?: readonly LedgerEntryType[];
  budgetId?: string | null;
  incomeIds?: readonly string[];
  transferGroupId?: string;
};

export interface LedgerRepository {
  append(userId: string, entries: LedgerEntry[]): Promise<void>;
  find(userId: string, id: string): Promise<LedgerEntry | null>;
  /** Each void* marks matching non-voided rows and returns how many it changed. */
  voidByIncome(userId: string, incomeId: string, reason: string | null, at: Date): Promise<number>;
  voidById(userId: string, id: string, reason: string | null, at: Date): Promise<number>;
  voidByTransferGroup(
    userId: string,
    groupId: string,
    reason: string | null,
    at: Date,
  ): Promise<number>;
  /**
   * Balance per budget (null = Unassigned) over non-voided rows: all-time, or only rows
   * dated on or before `upTo` (e.g. the balance at the end of last month).
   */
  balances(userId: string, upTo?: IsoDate): Promise<Map<string | null, Decimal>>;
  /** One row per budget that has ever had an entry, with this range's assigned and spent. */
  monthTotals(userId: string, from: IsoDate, to: IsoDate): Promise<BudgetMonth[]>;
  /** Matching rows, voided ones included, newest `occurredOn` first. */
  list(userId: string, filter: LedgerFilter): Promise<LedgerEntry[]>;
  /** Every user with at least one ledger row: the month-close job iterates over them. */
  usersWithEntries(): Promise<string[]>;
  /** Whether the user (or one budget) has any entry, voided or not. */
  hasAny(userId: string, budgetId?: string): Promise<boolean>;
}
