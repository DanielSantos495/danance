import Decimal from "decimal.js";
import type { Budget } from "../../domain/finance/budgets.ts";
import { fixedIncomeStatus } from "../../domain/finance/fixed-income.ts";
import type { BudgetMonth } from "../../domain/finance/ledger.ts";
import { isReviewVisible, leftoverTag } from "../../domain/finance/leftovers.ts";
import { type MonthSentence, monthPace, monthSentence } from "../../domain/finance/overview.ts";
import { goalProgressPct, type SavingsGoal } from "../../domain/finance/savings.ts";
import type { BaseCurrency } from "../../domain/money/money.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import {
  type IsoDate,
  type Period,
  periodOf,
  periodRange,
  previousPeriod,
} from "../../domain/time/calendar.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import { fixedIncomeConfig, handledPeriods } from "./fixed-income-use-cases.ts";
import { unrecordedMonthlyAverageOf } from "./leftover-use-cases.ts";
import { userCalendar } from "./user-calendar.ts";

export type PendingCard =
  | { kind: "fixed_income"; period: Period; date: IsoDate; amount: Decimal }
  | { kind: "goal_completed"; goalId: string; budgetName: string; target: Decimal }
  | {
      kind: "leftover";
      itemId: string;
      /** null = Sin asignar (and then `budgetName` is null too). */
      budgetId: string | null;
      budgetName: string | null;
      period: Period;
      /** What was left at the close. */
      amount: Decimal;
      /** What the budget holds now: the most any action can take. */
      available: Decimal;
      /** Preselected "Mover a": the investment budget, never the card's own budget. */
      defaultTargetId: string | null;
    };

/** A budget's month figures plus the leftover tag ("Incluye X sobrantes de {mes}"). */
export type BudgetMonthWithLeftover = BudgetMonth & { leftover: Decimal };

/** Where "Mover" can send money: an active budget, or Sin asignar (`id: null`). */
export type MoveTarget = { id: string | null; name: string | null };

export type Overview = {
  today: IsoDate;
  period: Period;
  currency: BaseCurrency;
  sentence: MonthSentence;
  unassigned: BudgetMonthWithLeftover;
  budgets: (Budget & BudgetMonthWithLeftover)[];
  /** The month the leftover tags come from (the previous one). */
  leftoverPeriod: Period;
  moveTargets: MoveTarget[];
  unrecordedMonthlyAverage: Decimal | null;
  pots: {
    budget: Budget;
    balance: Decimal;
    goal: SavingsGoal | null;
    progressPct: number | null;
  }[];
  pending: PendingCard[];
  hasBudgets: boolean;
};

export interface OverviewUseCases {
  get(userId: string): Promise<Overview>;
}

const emptyMonth = (budgetId: string | null): BudgetMonth => ({
  budgetId,
  available: new Decimal(0),
  assigned: new Decimal(0),
  spent: new Decimal(0),
});

/** Read model: one query-heavy method shaped exactly for the dashboard, no writes. */
export function createOverviewUseCases(deps: Pick<FinanceDeps, "uow" | "settings" | "clock">) {
  const { uow, settings, clock } = deps;

  return {
    async get(userId: string): Promise<Overview> {
      const cal = await userCalendar(settings, clock, userId);
      const period = periodOf(cal.today);
      const { from, to } = periodRange(period);
      const read = uow.read;
      const leftoverPeriod = previousPeriod(period);
      const [all, months, goals, pendingGoals, handled, saved, incomeTotals] = await Promise.all([
        read.budgets.listAll(userId),
        read.ledger.monthTotals(userId, from, to),
        read.goals.listAll(userId),
        read.goals.listPendingAcknowledgement(userId),
        handledPeriods(read, userId, cal.today),
        settings.find(userId),
        read.incomes.monthlyTotals(userId, period, period),
      ]);
      const [carried, reviewItems, unrecordedMonthlyAverage] = await Promise.all([
        read.ledger.balances(userId, periodRange(leftoverPeriod).to),
        read.reviewItems.listPending(userId),
        unrecordedMonthlyAverageOf(read, userId, cal.currency),
      ]);
      const monthOf = (budgetId: string | null) =>
        months.find((m) => m.budgetId === budgetId) ?? emptyMonth(budgetId);
      const kindOf = new Map(all.map((b) => [b.id, b.kind]));
      const active = all.filter((b) => b.status === "active");
      // The month figures plus the tag: what is left today of last month's closing balance.
      const withLeftover = (budgetId: string | null): BudgetMonthWithLeftover => {
        const month = monthOf(budgetId);
        const carriedOut = Decimal.max(0, carried.get(budgetId) ?? new Decimal(0));
        return { ...month, leftover: leftoverTag(carriedOut, month.available) };
      };
      const moveTargets: MoveTarget[] = [
        ...active.map((b) => ({ id: b.id, name: b.name })),
        { id: null, name: null },
      ];
      const investmentId = active.find((b) => b.role === "investment")?.id ?? null;

      // Pace counts spending budgets plus Unassigned; pots are saving, not spending.
      const spendingMonths = months.filter(
        (m) => m.budgetId === null || kindOf.get(m.budgetId) === "spending",
      );
      const pace = monthPace({
        today: cal.today,
        assigned: spendingMonths.reduce((s, m) => s.plus(m.assigned), new Decimal(0)),
        spent: spendingMonths.reduce((s, m) => s.plus(m.spent), new Decimal(0)),
      });

      const pending: PendingCard[] = [];
      const config = fixedIncomeConfig(saved ?? DEFAULT_SETTINGS);
      const status = fixedIncomeStatus({
        config,
        today: cal.today,
        localHour: cal.localHour,
        handled,
      });
      if (status.kind === "confirm" && config) {
        pending.push({
          kind: "fixed_income",
          period: status.period,
          date: status.date,
          amount: config.amount,
        });
      }
      for (const goal of pendingGoals) {
        pending.push({
          kind: "goal_completed",
          goalId: goal.id,
          budgetName: all.find((b) => b.id === goal.budgetId)?.name ?? "",
          target: goal.targetAmount,
        });
      }

      // Leftover cards go last: the fixed income and goals are more time-sensitive.
      for (const item of reviewItems) {
        const budget = item.budgetId === null ? null : all.find((b) => b.id === item.budgetId);
        const available = monthOf(item.budgetId).available;
        const budgetActive =
          item.budgetId === null || (budget?.status === "active" && budget.kind === "spending");
        if (!isReviewVisible(item, { today: cal.today, available, budgetActive })) continue;
        const firstOther = moveTargets.find((t) => t.id !== item.budgetId)?.id ?? null;
        pending.push({
          kind: "leftover",
          itemId: item.id,
          budgetId: item.budgetId,
          budgetName: budget?.name ?? null,
          period: item.period,
          amount: item.amount,
          available,
          defaultTargetId:
            investmentId !== null && investmentId !== item.budgetId ? investmentId : firstOther,
        });
      }

      return {
        today: cal.today,
        period,
        currency: cal.currency,
        sentence: monthSentence(incomeTotals.length > 0, pace),
        unassigned: withLeftover(null),
        budgets: active
          .filter((b) => b.kind === "spending")
          .map((b) => ({ ...b, ...withLeftover(b.id) })),
        leftoverPeriod,
        moveTargets,
        unrecordedMonthlyAverage,
        pots: active
          .filter((b) => b.kind === "savings")
          .map((budget) => {
            const balance = monthOf(budget.id).available;
            const goal =
              goals.find((g) => g.budgetId === budget.id && g.status === "active") ?? null;
            return {
              budget,
              balance,
              goal,
              progressPct: goal ? goalProgressPct(balance, goal.targetAmount) : null,
            };
          }),
        pending,
        hasBudgets: active.length > 0,
      };
    },
  } satisfies OverviewUseCases;
}
