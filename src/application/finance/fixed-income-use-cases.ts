import type Decimal from "decimal.js";
import {
  type FixedIncomeConfig,
  fixedIncomeStatus,
  shouldAutoRegister,
} from "../../domain/finance/fixed-income.ts";
import type { Income } from "../../domain/finance/income.ts";
import type { UserSettings } from "../../domain/settings/settings.ts";
import { type IsoDate, type Period, periodOf, previousPeriod } from "../../domain/time/calendar.ts";
import type { FinanceRepositories } from "../../ports/finance-unit-of-work.ts";
import type { FinanceDeps } from "./budget-use-cases.ts";
import { InvalidInputError } from "./errors.ts";
import type { IncomeUseCases } from "./income-use-cases.ts";
import { userCalendar } from "./user-calendar.ts";

export interface FixedIncomeUseCases {
  /** The user confirms this month's fixed income from the dashboard card (amount editable). */
  confirm(
    userId: string,
    input: { period: Period; amount: Decimal; receivedOn: IsoDate },
  ): Promise<Income>;
  /** The user says "not this month": the card goes away and nothing is registered. */
  skip(userId: string, period: Period): Promise<void>;
  /** Hourly job: registers every due automatic fixed income exactly once per month. */
  registerDueAutoIncomes(): Promise<{ registered: number }>;
}

type Deps = FinanceDeps & {
  incomes: Pick<IncomeUseCases, "registerInTx">;
  /** Called when one user's registration fails; the job keeps going with the others. */
  onUserError: (error: unknown, userId: string) => void;
};

/** The fixed-income part of a user's settings, or null when it isn't configured. */
export function fixedIncomeConfig(settings: UserSettings): FixedIncomeConfig {
  if (settings.fixedIncomeAmount === null || settings.fixedIncomeDay === null) return null;
  return {
    amount: settings.fixedIncomeAmount,
    day: settings.fixedIncomeDay,
    auto: settings.fixedIncomeAuto,
    since: settings.fixedIncomeSince,
  };
}

/** Which of this month and last month already have a fixed-income row (registered/skipped). */
export async function handledPeriods(
  read: Pick<FinanceRepositories, "fixedIncomePeriods">,
  userId: string,
  today: IsoDate,
): Promise<Set<Period>> {
  const current = periodOf(today);
  const periods = [current, previousPeriod(current)];
  const rows = await Promise.all(periods.map((p) => read.fixedIncomePeriods.find(userId, p)));
  return new Set(periods.filter((_, i) => rows[i] !== null));
}

export function createFixedIncomeUseCases(deps: Deps): FixedIncomeUseCases {
  const { uow, settings, clock, incomes } = deps;

  return {
    async confirm(userId, input) {
      const cal = await userCalendar(settings, clock, userId);
      return uow.write(userId, async (repos) => {
        // Idempotency key first: if the period already has a row, this is a repeat.
        const claimed = await repos.fixedIncomePeriods.insert(userId, {
          period: input.period,
          status: "registered",
          incomeId: null,
        });
        if (!claimed) throw new InvalidInputError([{ field: "period", code: "already_handled" }]);
        const income = await incomes.registerInTx(
          repos,
          userId,
          {
            amount: input.amount,
            receivedOn: input.receivedOn,
            note: "",
            mode: "all",
            targetBudgetId: null,
          },
          "fixed_confirmed",
          cal,
        );
        await repos.fixedIncomePeriods.setIncome(userId, input.period, income.id);
        return income;
      });
    },

    async skip(userId, period) {
      await uow.write(userId, (repos) =>
        repos.fixedIncomePeriods.insert(userId, { period, status: "skipped", incomeId: null }),
      );
    },

    async registerDueAutoIncomes() {
      let registered = 0;
      for (const { userId, settings: saved } of await settings.listUsersWithAutoFixedIncome()) {
        // try/catch per user: one bad row (or a deleted budget) must not block everyone else.
        try {
          const cal = await userCalendar(settings, clock, userId);
          const config = fixedIncomeConfig(saved);
          if (!config) continue;
          const status = fixedIncomeStatus({
            config,
            today: cal.today,
            localHour: cal.localHour,
            handled: await handledPeriods(uow.read, userId, cal.today),
          });
          if (
            status.kind !== "auto_pending" ||
            !shouldAutoRegister(status, cal.today, cal.localHour)
          ) {
            continue;
          }
          const done = await uow.write(userId, async (repos) => {
            // The period row is the lock that makes the job idempotent: a second run (or a
            // second worker) finds it already inserted and stops before touching money.
            const claimed = await repos.fixedIncomePeriods.insert(userId, {
              period: status.period,
              status: "registered",
              incomeId: null,
            });
            if (!claimed) return false;
            const income = await incomes.registerInTx(
              repos,
              userId,
              {
                amount: config.amount,
                receivedOn: status.date,
                note: "",
                mode: "all",
                targetBudgetId: null,
              },
              "fixed_auto",
              cal,
            );
            await repos.fixedIncomePeriods.setIncome(userId, status.period, income.id);
            return true;
          });
          if (done) registered += 1;
        } catch (error) {
          deps.onUserError(error, userId);
        }
      }
      return { registered };
    },
  };
}
