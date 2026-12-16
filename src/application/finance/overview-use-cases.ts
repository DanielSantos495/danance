import Decimal from "decimal.js";
import type { Budget } from "../../domain/finance/budgets.ts";
import { fixedIncomeStatus } from "../../domain/finance/fixed-income.ts";
import type { BudgetMonth } from "../../domain/finance/ledger.ts";
import { type MonthSentence, monthPace, monthSentence } from "../../domain/finance/overview.ts";
import { goalProgressPct, type SavingsGoal } from "../../domain/finance/savings.ts";
import type { BaseCurrency } from "../../domain/money/money.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import { type IsoDate, type Period, periodOf, periodRange } from "../../domain/time/calendar.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import { fixedIncomeConfig } from "./fixed-income-use-cases.ts";
import { userCalendar } from "./user-calendar.ts";

export type PendingCard =
  | { kind: "fixed_income"; period: Period; date: IsoDate; amount: Decimal }
  | { kind: "goal_completed"; goalId: string; budgetName: string; target: Decimal };

export type Overview = {
  today: IsoDate;
  period: Period;
  currency: BaseCurrency;
  sentence: MonthSentence;
  unassigned: BudgetMonth;
  budgets: (Budget & BudgetMonth)[];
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
      const [all, months, goals, pendingGoals, handled, saved, incomeTotals] = await Promise.all([
        read.budgets.listAll(userId),
        read.ledger.monthTotals(userId, from, to),
        read.goals.listAll(userId),
        read.goals.listPendingAcknowledgement(userId),
        read.fixedIncomePeriods.find(userId, period),
        settings.find(userId),
        read.incomes.monthlyTotals(userId, period, period),
      ]);
      const monthOf = (budgetId: string | null) =>
        months.find((m) => m.budgetId === budgetId) ?? emptyMonth(budgetId);
      const kindOf = new Map(all.map((b) => [b.id, b.kind]));
      const active = all.filter((b) => b.status === "active");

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
        handled: handled !== null,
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

      return {
        today: cal.today,
        period,
        currency: cal.currency,
        sentence: monthSentence(incomeTotals.length > 0, pace),
        unassigned: monthOf(null),
        budgets: active
          .filter((b) => b.kind === "spending")
          .map((b) => ({ ...b, ...monthOf(b.id) })),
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
