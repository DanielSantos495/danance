import Decimal from "decimal.js";
import type { LedgerEntry } from "../../domain/finance/ledger.ts";
import {
  planClose,
  type ReviewItem,
  snoozeUntil,
  unrecordedAverage,
} from "../../domain/finance/leftovers.ts";
import { type BaseCurrency, MINOR_DECIMALS, validateAmount } from "../../domain/money/money.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import { type Period, periodOf, periodRange, previousPeriod } from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { ReviewResolution } from "../../ports/repositories/review-item-repository.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import {
  ArchivedBudgetError,
  type InputIssue,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";
import { cleanText } from "./income-use-cases.ts";
import { transferInTx } from "./transfer-use-cases.ts";
import { userCalendar } from "./user-calendar.ts";

/** How many closed months the "se te escapan" average looks back over (decision 11). */
export const UNRECORDED_WINDOW_MONTHS = 6;

export interface LeftoverUseCases {
  /** Closes the user's previous month once: writes its review items, supersedes older ones. */
  closeDueMonth(userId: string): Promise<{ closed: boolean; items: number }>;
  /** Hourly job: `closeDueMonth` for every user with ledger entries. */
  closeDueMonths(): Promise<{ closed: number; items: number }>;
  /** "Mover": transfers part or all of the leftover (dated today) and resolves the card. */
  move(
    userId: string,
    itemId: string,
    input: { toBudgetId: string | null; amount: Decimal; note: string },
  ): Promise<void>;
  /** "Dejarlo ahí": resolves the card; the money and its tag stay. */
  keep(userId: string, itemId: string): Promise<void>;
  /** "Me lo gasté sin registrar": an unrecorded adjustment dated in the reviewed month. */
  writeOff(userId: string, itemId: string, input: { amount: Decimal; note: string }): Promise<void>;
  /** "Después": hides the card for the user's `reviewEveryDays`. */
  snooze(userId: string, itemId: string): Promise<void>;
  voidAdjustment(userId: string, entryId: string, reason: string | null): Promise<void>;
  /** The month's unrecorded adjustments, voided ones included, newest first. */
  listAdjustments(userId: string, period: Period): Promise<LedgerEntry[]>;
  unrecordedMonthlyAverage(userId: string): Promise<Decimal | null>;
}

type Deps = FinanceDeps & {
  /** Called when one user's close fails; the job keeps going with the others. */
  onUserError: (error: unknown, userId: string) => void;
};

const alreadyResolved = () => new InvalidInputError([{ field: "form", code: "already_resolved" }]);

// Loads an item that must still be pending: a second tab (or a double click) gets a clear
// "already decided" error instead of acting twice.
async function requirePending(repos: FinanceRepositories, userId: string, itemId: string) {
  const item = await repos.reviewItems.find(userId, itemId);
  if (!item) throw new NotFoundError("review item");
  if (item.status !== "pending") throw alreadyResolved();
  return item;
}

// The compare-and-set update returns false when someone resolved the item in between.
async function resolveOrFail(
  repos: FinanceRepositories,
  userId: string,
  itemId: string,
  status: ReviewResolution,
  at: Date,
) {
  if (!(await repos.reviewItems.resolve(userId, itemId, status, at))) throw alreadyResolved();
}

/**
 * "En promedio se te escapan X al mes": unrecorded adjustments over the last closed months,
 * divided by how many were closed. Shared with the dashboard's read model.
 */
export async function unrecordedMonthlyAverageOf(
  read: Pick<FinanceRepositories, "monthCloses" | "ledger">,
  userId: string,
  currency: BaseCurrency,
): Promise<Decimal | null> {
  const closed = await read.monthCloses.listRecent(userId, UNRECORDED_WINDOW_MONTHS);
  const newest = closed[0];
  const oldest = closed.at(-1);
  if (!newest || !oldest) return null;
  const entries = await read.ledger.list(userId, {
    from: periodRange(oldest).from,
    to: periodRange(newest).to,
    types: ["unrecorded_adjustment"],
  });
  const total = entries
    .filter((e) => !e.voidedAt)
    .reduce((sum, e) => sum.plus(e.amount.abs()), new Decimal(0));
  return unrecordedAverage(total, closed.length, MINOR_DECIMALS[currency]);
}

export function createLeftoverUseCases(deps: Deps): LeftoverUseCases {
  const { uow, settings, clock, newId, onUserError } = deps;

  async function closeDueMonth(userId: string) {
    const cal = await userCalendar(settings, clock, userId);
    // The month before today's local month: on Jan 1st in Bogotá that is December, even
    // though UTC may already be a few hours into January (or still in December).
    const period = previousPeriod(periodOf(cal.today));
    return uow.write(userId, async (repos) => {
      // Idempotency key first: if the row already exists, this month was closed before.
      if (!(await repos.monthCloses.insert(userId, period))) return { closed: false, items: 0 };
      // Sequential on purpose: inside a transaction every query shares ONE connection, which
      // runs one query at a time; Promise.all would only queue them (and pg@9 rejects that).
      const balancesAtEnd = await repos.ledger.balances(userId, periodRange(period).to);
      const active = await repos.budgets.listActive(userId);
      const pending = await repos.reviewItems.listPending(userId);
      const plan = planClose({
        reviewable: [...active.filter((b) => b.kind === "spending").map((b) => b.id), null],
        balancesAtEnd,
        pendingOlder: pending.filter((item) => item.period < period),
      });
      const items: ReviewItem[] = plan.create.map((c) => ({
        id: newId(),
        budgetId: c.budgetId,
        period,
        amount: c.amount,
        status: "pending",
        nextRemindOn: null,
        resolvedAt: null,
      }));
      await repos.reviewItems.supersede(userId, plan.supersede);
      const inserted = await repos.reviewItems.insertMany(userId, items);
      return { closed: true, items: inserted };
    });
  }

  return {
    closeDueMonth,

    async closeDueMonths() {
      let closed = 0;
      let items = 0;
      for (const userId of await uow.read.ledger.usersWithEntries()) {
        // try/catch per user: one broken account must not stop everyone else's close.
        try {
          const result = await closeDueMonth(userId);
          if (result.closed) closed += 1;
          items += result.items;
        } catch (error) {
          onUserError(error, userId);
        }
      }
      return { closed, items };
    },

    async move(userId, itemId, input) {
      const cal = await userCalendar(settings, clock, userId);
      await uow.write(userId, async (repos) => {
        const item = await requirePending(repos, userId, itemId);
        const now = clock.now();
        await transferInTx(
          repos,
          userId,
          {
            fromBudgetId: item.budgetId,
            toBudgetId: input.toBudgetId,
            amount: input.amount,
            occurredOn: cal.today,
            note: input.note,
          },
          cal,
          newId,
          now,
        );
        await resolveOrFail(repos, userId, itemId, "moved", now);
      });
    },

    async keep(userId, itemId) {
      await uow.write(userId, async (repos) => {
        await requirePending(repos, userId, itemId);
        await resolveOrFail(repos, userId, itemId, "kept", clock.now());
      });
    },

    async writeOff(userId, itemId, input) {
      const cal = await userCalendar(settings, clock, userId);
      await uow.write(userId, async (repos) => {
        const item = await requirePending(repos, userId, itemId);
        const issues: InputIssue[] = [];
        const amountIssue = validateAmount(input.amount, cal.currency);
        if (amountIssue) issues.push({ field: "amount", code: amountIssue });
        const note = cleanText(input.note, "note", issues);
        if (issues.length > 0) throw new InvalidInputError(issues);
        if (item.budgetId !== null) {
          const budget = await repos.budgets.find(userId, item.budgetId);
          if (budget?.status !== "active") {
            throw new InvalidInputError([{ field: "form", code: "not_a_source" }]);
          }
        }
        // The entry is dated in the reviewed month, so it can't admit more than that month
        // left over (money that arrived later was never part of this leftover).
        if (input.amount.gt(item.amount)) {
          throw new InvalidInputError([{ field: "amount", code: "exceeds_leftover" }]);
        }
        const available =
          (await repos.ledger.balances(userId)).get(item.budgetId) ?? new Decimal(0);
        if (input.amount.gt(available)) {
          throw new InvalidInputError([{ field: "amount", code: "insufficient_funds" }]);
        }
        const now = clock.now();
        await repos.ledger.append(userId, [
          {
            id: newId(),
            budgetId: item.budgetId,
            type: "unrecorded_adjustment",
            amount: input.amount.neg(),
            currency: cal.currency,
            // Dated when the money actually went: the last day of the reviewed month.
            occurredOn: periodRange(item.period).to,
            incomeId: null,
            transferGroupId: null,
            note,
            voidedAt: null,
            voidReason: null,
          },
        ]);
        await resolveOrFail(repos, userId, itemId, "written_off", now);
      });
    },

    async snooze(userId, itemId) {
      const cal = await userCalendar(settings, clock, userId);
      const { reviewEveryDays } = (await settings.find(userId)) ?? DEFAULT_SETTINGS;
      await uow.write(userId, async (repos) => {
        await requirePending(repos, userId, itemId);
        await repos.reviewItems.snooze(userId, itemId, snoozeUntil(cal.today, reviewEveryDays));
      });
    },

    voidAdjustment(userId, entryId, reason) {
      return uow.write(userId, async (repos) => {
        const issues: InputIssue[] = [];
        const cleanReason = cleanText(reason, "reason", issues) || null;
        if (issues.length > 0) throw new InvalidInputError(issues);
        const entry = await repos.ledger.find(userId, entryId);
        if (entry?.type !== "unrecorded_adjustment") throw new NotFoundError("adjustment");
        if (entry.voidedAt) return;
        // Voiding gives money back, so no balance goes negative; but an archived budget
        // can't hold money (archiving needs a zero balance), same rule as an expense void.
        if (entry.budgetId !== null) {
          const budget = await repos.budgets.find(userId, entry.budgetId);
          if (budget?.status === "archived") throw new ArchivedBudgetError();
        }
        // The card stays resolved: history is never rewritten.
        await repos.ledger.voidById(userId, entryId, cleanReason, clock.now());
      });
    },

    listAdjustments(userId, period) {
      const { from, to } = periodRange(period);
      return uow.read.ledger.list(userId, { from, to, types: ["unrecorded_adjustment"] });
    },

    async unrecordedMonthlyAverage(userId) {
      const cal = await userCalendar(settings, clock, userId);
      return unrecordedMonthlyAverageOf(uow.read, userId, cal.currency);
    },
  };
}
