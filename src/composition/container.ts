import { Resend } from "resend";
import {
  type BudgetUseCases,
  createBudgetUseCases,
  type FinanceDeps,
} from "../application/finance/budget-use-cases.ts";
import {
  createExpenseUseCases,
  type ExpenseUseCases,
} from "../application/finance/expense-use-cases.ts";
import {
  createFixedIncomeUseCases,
  type FixedIncomeUseCases,
} from "../application/finance/fixed-income-use-cases.ts";
import {
  createIncomeUseCases,
  type IncomeUseCases,
} from "../application/finance/income-use-cases.ts";
import {
  createOverviewUseCases,
  type OverviewUseCases,
} from "../application/finance/overview-use-cases.ts";
import {
  createSavingsUseCases,
  type SavingsUseCases,
} from "../application/finance/savings-use-cases.ts";
import {
  createSettingsUseCases,
  type SettingsUseCases,
} from "../application/settings/settings-use-cases.ts";
import { type Auth, createAuth } from "../infra/auth/auth.ts";
import { type Env, getEnv } from "../infra/config/env.ts";
import { createAesGcmVault } from "../infra/crypto/aes-gcm-vault.ts";
import type { Db } from "../infra/db/client.ts";
import { createDb, pingDatabase } from "../infra/db/client.ts";
import { newId } from "../infra/db/id.ts";
import { createDrizzleFinanceUnitOfWork } from "../infra/db/repositories/drizzle-finance-unit-of-work.ts";
import { createDrizzleUserSecretRepository } from "../infra/db/repositories/drizzle-user-secret-repository.ts";
import { createDrizzleUserSettingsRepository } from "../infra/db/repositories/drizzle-user-settings-repository.ts";
import { createOutboxMailer } from "../infra/email/outbox/outbox-mailer.ts";
import { createResendMailer } from "../infra/email/resend/resend-mailer.ts";
import { createLogger, type Logger } from "../infra/logging/logger.ts";
import { systemClock } from "../infra/time/system-clock.ts";
import type { Mailer } from "../ports/mailer.ts";

export interface Container {
  env: Env;
  logger: Logger;
  db: Db;
  mailer: Mailer;
  auth: Auth;
  settings: SettingsUseCases;
  budgets: BudgetUseCases;
  incomes: IncomeUseCases;
  expenses: ExpenseUseCases;
  savings: SavingsUseCases;
  fixedIncome: FixedIncomeUseCases;
  overview: OverviewUseCases;
  pingDatabase(): Promise<boolean>;
}

let container: Container | undefined;

/**
 * Composition root: the single place that builds the concrete adapters (database, logger)
 * and hands them out. Routes call this instead of importing infra, so swapping an adapter
 * (or a fake in tests) never touches business code. Built once, on first use.
 */
export function getContainer(): Container {
  if (container) return container;
  const env = getEnv();
  const logger = createLogger({ level: env.LOG_LEVEL });
  const { db, pool } = createDb(env.DATABASE_URL, (err) =>
    logger.error({ err }, "pg idle client error"),
  );
  // Pick the adapter by config: files on disk in dev/e2e, the real Resend API otherwise.
  // parseEnv already guarantees RESEND_API_KEY exists when MAIL_TRANSPORT=resend.
  const mailer: Mailer =
    env.MAIL_TRANSPORT === "outbox"
      ? createOutboxMailer({ dir: env.OUTBOX_DIR })
      : createResendMailer({ client: new Resend(env.RESEND_API_KEY), from: env.MAIL_FROM });
  // Built once and shared by every request, like the db pool (no per-request setup cost).
  const auth = createAuth({ db, env, mailer, logger });
  // Key version 1; a future rotation adds version 2 to the map and bumps currentVersion.
  const vault = createAesGcmVault({
    keys: new Map([[1, env.DATA_ENCRYPTION_KEY]]),
    currentVersion: 1,
  });
  const financeUow = createDrizzleFinanceUnitOfWork(db);
  const settingsRepo = createDrizzleUserSettingsRepository(db);
  const settings = createSettingsUseCases({
    settings: settingsRepo,
    secrets: createDrizzleUserSecretRepository(db),
    vault,
    ledger: financeUow.read.ledger,
  });
  const finance = buildFinance({
    uow: financeUow,
    settings: settingsRepo,
    clock: systemClock,
    newId,
    onUserError: (err, userId) => logger.error({ err, userId }, "fixed income registration failed"),
  });
  container = {
    env,
    logger,
    db,
    mailer,
    auth,
    settings,
    ...finance,
    pingDatabase: () => pingDatabase(pool),
  };
  return container;
}

/**
 * Wires every finance use case from the same dependencies. Shared with the worker's
 * container, so the web app and the job run the exact same business code.
 */
export function buildFinance(
  deps: FinanceDeps & { onUserError: (error: unknown, userId: string) => void },
) {
  const incomes = createIncomeUseCases(deps);
  return {
    budgets: createBudgetUseCases(deps),
    incomes,
    expenses: createExpenseUseCases(deps),
    savings: createSavingsUseCases(deps),
    fixedIncome: createFixedIncomeUseCases({ ...deps, incomes }),
    overview: createOverviewUseCases(deps),
  };
}
