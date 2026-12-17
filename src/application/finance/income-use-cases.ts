import Decimal from "decimal.js";
import { distributeIncome } from "../../domain/finance/distribution.ts";
import type {
  Allocation,
  DistributionMode,
  Income,
  IncomeSource,
} from "../../domain/finance/income.ts";
import type { LedgerEntry } from "../../domain/finance/ledger.ts";
import { validateAmount } from "../../domain/money/money.ts";
import {
  type IsoDate,
  type Period,
  periodOf,
  periodRange,
  previousPeriod,
} from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import {
  ArchivedBudgetError,
  type InputIssue,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";
import { completeReachedGoals } from "./goal-completion.ts";
import { type UserCalendar, userCalendar } from "./user-calendar.ts";

export type IncomeInput = {
  amount: Decimal;
  receivedOn: IsoDate;
  note: string;
  mode: DistributionMode;
  targetBudgetId: string | null;
};

export type IncomeWithAllocations = Income & { allocations: Allocation[] };

export const MAX_NOTE_LENGTH = 200;

export interface IncomeUseCases {
  register(userId: string, input: IncomeInput, source?: IncomeSource): Promise<Income>;
  void(userId: string, id: string, reason: string | null): Promise<void>;
  /** Void plus re-enter in one transaction: either both happen or neither does. */
  correct(userId: string, id: string, input: IncomeInput): Promise<Income>;
  listMonth(
    userId: string,
    period: Period,
  ): Promise<{ incomes: IncomeWithAllocations[]; total: Decimal }>;
  /** Non-voided totals for the last `months` months, oldest first; empty months omitted. */
  monthlyTotals(userId: string, months?: number): Promise<{ period: Period; total: Decimal }[]>;
  /** The shared registration path, for callers already inside a `write` (fixed incomes). */
  registerInTx(
    repos: FinanceRepositories,
    userId: string,
    input: IncomeInput,
    source: IncomeSource,
    cal: UserCalendar,
  ): Promise<Income>;
}

/** Trims a free-text note or void reason and enforces its length. */
export function cleanText(text: string | null, field: string, issues: InputIssue[]) {
  const trimmed = (text ?? "").trim();
  if (trimmed.length > MAX_NOTE_LENGTH) issues.push({ field, code: "too_long" });
  return trimmed;
}

export function createIncomeUseCases(deps: FinanceDeps): IncomeUseCases {
  const { uow, settings, clock, newId } = deps;

  async function registerInTx(
    repos: FinanceRepositories,
    userId: string,
    input: IncomeInput,
    source: IncomeSource,
    cal: UserCalendar,
  ): Promise<Income> {
    const issues: InputIssue[] = [];
    const amountIssue = validateAmount(input.amount, cal.currency);
    if (amountIssue) issues.push({ field: "amount", code: amountIssue });
    if (input.receivedOn > cal.today) issues.push({ field: "receivedOn", code: "future_date" });
    const note = cleanText(input.note, "note", issues);
    const targetBudgetId = input.mode === "single" ? input.targetBudgetId : null;
    if (input.mode === "single") {
      if (!targetBudgetId) issues.push({ field: "targetBudgetId", code: "required" });
      else {
        const target = await repos.budgets.find(userId, targetBudgetId);
        if (target?.status !== "active") {
          issues.push({ field: "targetBudgetId", code: "target_unavailable" });
        }
      }
    }
    if (issues.length > 0) throw new InvalidInputError(issues);

    // Percentages are read now, inside the lock: an income uses the split in force when it
    // is registered, so later percentage changes never rewrite past incomes.
    const active = await repos.budgets.listActive(userId);
    const allocations = distributeIncome({
      amount: input.amount,
      currency: cal.currency,
      mode: input.mode,
      budgets: active.map((b) => ({ id: b.id, percentage: b.percentage })),
      targetBudgetId,
    });
    const income: Income = {
      id: newId(),
      amount: input.amount,
      currency: cal.currency,
      receivedOn: input.receivedOn,
      source,
      distributionMode: input.mode,
      targetBudgetId,
      note,
      voidedAt: null,
      voidReason: null,
    };
    await repos.incomes.insert(userId, income);
    await repos.ledger.append(
      userId,
      allocations.map(
        (a): LedgerEntry => ({
          id: newId(),
          budgetId: a.budgetId,
          type: "allocation",
          amount: a.amount,
          currency: cal.currency,
          occurredOn: input.receivedOn,
          incomeId: income.id,
          transferGroupId: null,
          note: "",
          voidedAt: null,
          voidReason: null,
        }),
      ),
    );
    await completeReachedGoals(
      repos,
      userId,
      allocations.map((a) => a.budgetId),
      clock.now(),
    );
    return income;
  }

  async function voidInTx(
    repos: FinanceRepositories,
    userId: string,
    id: string,
    reason: string | null,
  ): Promise<void> {
    const issues: InputIssue[] = [];
    const cleanReason = cleanText(reason, "reason", issues) || null;
    if (issues.length > 0) throw new InvalidInputError(issues);
    const income = await repos.incomes.find(userId, id);
    if (!income) throw new NotFoundError("income");
    // Idempotent: voiding twice (a double click) changes nothing and is not an error.
    if (income.voidedAt) return;

    const entries = (await repos.ledger.list(userId, { incomeIds: [id] })).filter(
      (e) => !e.voidedAt,
    );
    const balances = await repos.ledger.balances(userId);
    for (const entry of entries) {
      if (entry.budgetId === null) continue;
      const budget = await repos.budgets.find(userId, entry.budgetId);
      if (budget?.status === "archived") throw new ArchivedBudgetError();
      // Pots never go negative: if the money was already withdrawn, the void must wait.
      const after = (balances.get(entry.budgetId) ?? new Decimal(0)).minus(entry.amount);
      if (budget?.kind === "savings" && after.lt(0)) {
        throw new InvalidInputError([{ field: "income", code: "pot_would_go_negative" }]);
      }
    }
    const at = clock.now();
    await repos.incomes.markVoided(userId, id, cleanReason, at);
    await repos.ledger.voidByIncome(userId, id, cleanReason, at);
  }

  return {
    async register(userId, input, source = "manual") {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, (repos) => registerInTx(repos, userId, input, source, cal));
    },

    void(userId, id, reason) {
      return uow.write(userId, (repos) => voidInTx(repos, userId, id, reason));
    },

    async correct(userId, id, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, async (repos) => {
        const original = await repos.incomes.find(userId, id);
        if (!original) throw new NotFoundError("income");
        // Unlike a plain void, a correction is NOT idempotent: re-entering after an earlier
        // correction (a second tab, a double click) would count the same money twice.
        if (original.voidedAt) {
          throw new InvalidInputError([{ field: "form", code: "already_voided" }]);
        }
        await voidInTx(repos, userId, id, "Corregido");
        return registerInTx(repos, userId, input, original.source, cal);
      });
    },

    async listMonth(userId, period) {
      const { from, to } = periodRange(period);
      const incomes = await uow.read.incomes.listBetween(userId, from, to);
      const entries = await uow.read.ledger.list(userId, { incomeIds: incomes.map((i) => i.id) });
      return {
        incomes: incomes.map((income) => ({
          ...income,
          // `list` is newest first; reversed, allocations come back in budget order.
          allocations: entries
            .filter((e) => e.incomeId === income.id)
            .reverse()
            .map((e) => ({ budgetId: e.budgetId, amount: e.amount })),
        })),
        total: incomes
          .filter((i) => !i.voidedAt)
          .reduce((sum, i) => sum.plus(i.amount), new Decimal(0)),
      };
    },

    async monthlyTotals(userId, months = 12) {
      const cal = await userCalendar(settings, clock, userId);
      const to = periodOf(cal.today);
      let from = to;
      for (let i = 1; i < months; i += 1) from = previousPeriod(from);
      return uow.read.incomes.monthlyTotals(userId, from, to);
    },

    registerInTx,
  };
}
