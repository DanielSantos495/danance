import Decimal from "decimal.js";
import {
  type TransferSide,
  transferLegs,
  validateTransfer,
} from "../../domain/finance/transfers.ts";
import { validateAmount } from "../../domain/money/money.ts";
import { type IsoDate, type Period, periodRange } from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { IdGenerator } from "../../ports/id-generator.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import {
  ArchivedBudgetError,
  type InputIssue,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";
import { completeReachedGoals } from "./goal-completion.ts";
import { cleanText } from "./income-use-cases.ts";
import { type UserCalendar, userCalendar } from "./user-calendar.ts";

export type TransferInput = {
  /** null = Sin asignar. */
  fromBudgetId: string | null;
  toBudgetId: string | null;
  amount: Decimal;
  occurredOn: IsoDate;
  note: string;
};

/** One transfer as the budgets page lists it; `id` is its transfer group. */
export type TransferView = {
  id: string;
  from: string | null;
  to: string | null;
  amount: Decimal;
  occurredOn: IsoDate;
  note: string;
  voidedAt: Date | null;
};

export interface TransferUseCases {
  /** Moves money between budgets; returns the transfer group id. */
  transfer(userId: string, input: TransferInput): Promise<string>;
  /** Voids both legs of a transfer. */
  void(userId: string, groupId: string, reason: string | null): Promise<void>;
  /** The month's transfers (voided ones included), newest first. Pot withdrawals excluded. */
  listMonth(userId: string, period: Period): Promise<TransferView[]>;
}

// Sin asignar is always an active, kind-less side; a missing budget counts as inactive.
async function sideOf(
  repos: FinanceRepositories,
  userId: string,
  id: string | null,
): Promise<TransferSide> {
  if (id === null) return { id: null, kind: null, active: true };
  const budget = await repos.budgets.find(userId, id);
  return { id, kind: budget?.kind ?? null, active: budget?.status === "active" };
}

/**
 * Validates and writes one transfer inside the caller's `write` (under the per-user lock,
 * so the balance it checks can't change before the rows land). Shared with the leftover
 * review's "Mover", so both paths follow the exact same rules.
 */
export async function transferInTx(
  repos: FinanceRepositories,
  userId: string,
  input: TransferInput,
  cal: UserCalendar,
  newId: IdGenerator,
  now: Date,
): Promise<string> {
  const issues: InputIssue[] = [];
  const amountIssue = validateAmount(input.amount, cal.currency);
  if (amountIssue) issues.push({ field: "amount", code: amountIssue });
  if (input.occurredOn > cal.today) issues.push({ field: "occurredOn", code: "future_date" });
  const note = cleanText(input.note, "note", issues);
  if (issues.length > 0) throw new InvalidInputError(issues);

  // One query at a time: `repos` may be a transaction, whose single connection can't run
  // queries in parallel (Promise.all here would only queue them, and pg@9 rejects that).
  const from = await sideOf(repos, userId, input.fromBudgetId);
  const to = await sideOf(repos, userId, input.toBudgetId);
  const balances = await repos.ledger.balances(userId);
  const available = balances.get(input.fromBudgetId) ?? new Decimal(0);
  const ruleIssues = validateTransfer({ from, to, amount: input.amount, available });
  if (ruleIssues.length > 0) throw new InvalidInputError(ruleIssues);

  const groupId = newId();
  await repos.ledger.append(
    userId,
    transferLegs({
      groupId,
      outId: newId(),
      inId: newId(),
      from: input.fromBudgetId,
      to: input.toBudgetId,
      amount: input.amount,
      currency: cal.currency,
      occurredOn: input.occurredOn,
      note,
    }),
  );
  // Money landing in a pot can reach its goal, exactly as an income would.
  await completeReachedGoals(repos, userId, [input.toBudgetId], now);
  return groupId;
}

export function createTransferUseCases(deps: FinanceDeps): TransferUseCases {
  const { uow, settings, clock, newId } = deps;

  return {
    async transfer(userId, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, (repos) =>
        transferInTx(repos, userId, input, cal, newId, clock.now()),
      );
    },

    void(userId, groupId, reason) {
      return uow.write(userId, async (repos) => {
        const issues: InputIssue[] = [];
        const cleanReason = cleanText(reason, "reason", issues) || null;
        if (issues.length > 0) throw new InvalidInputError(issues);
        const legs = await repos.ledger.list(userId, { transferGroupId: groupId });
        // Only real transfers: a pot withdrawal's group is voided from the savings page.
        if (!legs.some((leg) => leg.type === "transfer_out")) throw new NotFoundError("transfer");
        if (legs.every((leg) => leg.voidedAt)) return;
        const balances = await repos.ledger.balances(userId);
        for (const leg of legs) {
          if (leg.voidedAt || leg.budgetId === null) continue;
          const budget = await repos.budgets.find(userId, leg.budgetId);
          if (budget?.status === "archived") throw new ArchivedBudgetError();
          // Voiding takes each leg's amount back out of its budget.
          const after = (balances.get(leg.budgetId) ?? new Decimal(0)).minus(leg.amount);
          if (budget?.kind === "savings" && after.lt(0)) {
            throw new InvalidInputError([{ field: "transfer", code: "pot_would_go_negative" }]);
          }
        }
        await repos.ledger.voidByTransferGroup(userId, groupId, cleanReason, clock.now());
      });
    },

    async listMonth(userId, period) {
      const { from, to } = periodRange(period);
      const legs = await uow.read.ledger.list(userId, {
        from,
        to,
        types: ["transfer_out", "transfer_in"],
      });
      // Pair the legs by group: the `out` leg names the source, the `in` leg the destination.
      const destination = new Map(
        legs.filter((l) => l.type === "transfer_in").map((l) => [l.transferGroupId, l.budgetId]),
      );
      return legs
        .filter((leg) => leg.type === "transfer_out" && leg.transferGroupId !== null)
        .map((leg) => ({
          id: leg.transferGroupId as string,
          from: leg.budgetId,
          to: destination.get(leg.transferGroupId) ?? null,
          amount: leg.amount.neg(),
          occurredOn: leg.occurredOn,
          note: leg.note,
          voidedAt: leg.voidedAt,
        }));
    },
  };
}
