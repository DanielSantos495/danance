import Decimal from "decimal.js";
import type { LedgerEntry } from "../../domain/finance/ledger.ts";
import { validateAmount } from "../../domain/money/money.ts";
import { type IsoDate, type Period, periodRange } from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import {
  ArchivedBudgetError,
  type InputIssue,
  InvalidInputError,
  NotFoundError,
} from "./errors.ts";
import { cleanText } from "./income-use-cases.ts";
import { type UserCalendar, userCalendar } from "./user-calendar.ts";

export type ExpenseInput = {
  amount: Decimal;
  spentOn: IsoDate;
  /** null = paid from Unassigned (Sin asignar). */
  budgetId: string | null;
  note: string;
};

export interface ExpenseUseCases {
  record(userId: string, input: ExpenseInput): Promise<LedgerEntry>;
  void(userId: string, id: string, reason: string | null): Promise<void>;
  correct(userId: string, id: string, input: ExpenseInput): Promise<LedgerEntry>;
  listMonth(
    userId: string,
    period: Period,
    budgetId?: string | null,
  ): Promise<{
    expenses: LedgerEntry[];
    totalsByBudget: { budgetId: string | null; total: Decimal }[];
  }>;
}

export function createExpenseUseCases(deps: FinanceDeps): ExpenseUseCases {
  const { uow, settings, clock, newId } = deps;

  async function recordInTx(
    repos: FinanceRepositories,
    userId: string,
    input: ExpenseInput,
    cal: UserCalendar,
  ): Promise<LedgerEntry> {
    const issues: InputIssue[] = [];
    const amountIssue = validateAmount(input.amount, cal.currency);
    if (amountIssue) issues.push({ field: "amount", code: amountIssue });
    if (input.spentOn > cal.today) issues.push({ field: "spentOn", code: "future_date" });
    const note = cleanText(input.note, "note", issues);
    if (input.budgetId !== null) {
      const budget = await repos.budgets.find(userId, input.budgetId);
      if (budget?.status !== "active") {
        issues.push({ field: "budgetId", code: "target_unavailable" });
      } else if (budget.kind !== "spending") {
        // Pots lose money only through withdrawals, which can't exceed the balance.
        issues.push({ field: "budgetId", code: "not_spending" });
      }
    }
    if (issues.length > 0) throw new InvalidInputError(issues);
    const entry: LedgerEntry = {
      id: newId(),
      budgetId: input.budgetId,
      type: "expense",
      // Stored signed: an expense is a negative movement, so SUM(amount) is the balance.
      amount: input.amount.neg(),
      currency: cal.currency,
      occurredOn: input.spentOn,
      incomeId: null,
      transferGroupId: null,
      note,
      voidedAt: null,
      voidReason: null,
    };
    await repos.ledger.append(userId, [entry]);
    return entry;
  }

  async function voidInTx(
    repos: FinanceRepositories,
    userId: string,
    id: string,
    reason: string | null,
  ) {
    const issues: InputIssue[] = [];
    const cleanReason = cleanText(reason, "reason", issues) || null;
    if (issues.length > 0) throw new InvalidInputError(issues);
    const entry = await repos.ledger.find(userId, id);
    if (entry?.type !== "expense") throw new NotFoundError("expense");
    if (entry.voidedAt) return;
    if (entry.budgetId !== null) {
      const budget = await repos.budgets.find(userId, entry.budgetId);
      if (budget?.status === "archived") throw new ArchivedBudgetError();
    }
    await repos.ledger.voidById(userId, id, cleanReason, clock.now());
  }

  return {
    async record(userId, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, (repos) => recordInTx(repos, userId, input, cal));
    },
    void(userId, id, reason) {
      return uow.write(userId, (repos) => voidInTx(repos, userId, id, reason));
    },
    async correct(userId, id, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, async (repos) => {
        const original = await repos.ledger.find(userId, id);
        if (original?.type !== "expense") throw new NotFoundError("expense");
        // A correction is not idempotent: re-entering twice would double the expense.
        if (original.voidedAt) {
          throw new InvalidInputError([{ field: "form", code: "already_voided" }]);
        }
        await voidInTx(repos, userId, id, "Corregido");
        return recordInTx(repos, userId, input, cal);
      });
    },
    async listMonth(userId, period, budgetId) {
      const { from, to } = periodRange(period);
      const expenses = await uow.read.ledger.list(userId, {
        from,
        to,
        types: ["expense"],
        ...(budgetId === undefined ? {} : { budgetId }),
      });
      // Map keeps insertion order, so totals follow the order budgets first appear.
      const totals = new Map<string | null, Decimal>();
      for (const e of [...expenses].reverse()) {
        if (e.voidedAt) continue;
        totals.set(e.budgetId, (totals.get(e.budgetId) ?? new Decimal(0)).minus(e.amount));
      }
      return {
        expenses,
        totalsByBudget: [...totals.entries()].map(([id, total]) => ({ budgetId: id, total })),
      };
    },
  };
}
