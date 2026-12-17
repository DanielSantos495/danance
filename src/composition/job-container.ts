import type { FixedIncomeUseCases } from "../application/finance/fixed-income-use-cases.ts";
import type { LeftoverUseCases } from "../application/finance/leftover-use-cases.ts";
import { getEnv } from "../infra/config/env.ts";
import { createDb } from "../infra/db/client.ts";
import { newId } from "../infra/db/id.ts";
import { createDrizzleFinanceUnitOfWork } from "../infra/db/repositories/drizzle-finance-unit-of-work.ts";
import { createDrizzleUserSettingsRepository } from "../infra/db/repositories/drizzle-user-settings-repository.ts";
import { createLogger, type Logger } from "../infra/logging/logger.ts";
import { systemClock } from "../infra/time/system-clock.ts";
import { buildFinance } from "./finance.ts";

export type JobContainer = {
  databaseUrl: string;
  logger: Logger;
  fixedIncome: FixedIncomeUseCases;
  leftovers: LeftoverUseCases;
  close(): Promise<void>;
};

/**
 * Composition root of the worker process: the same use cases as the web app, without the
 * web-only pieces (auth, mailer, encryption vault).
 */
export function buildJobContainer(): JobContainer {
  const env = getEnv();
  const logger = createLogger({ level: env.LOG_LEVEL });
  const { db, pool } = createDb(env.DATABASE_URL, (err) =>
    logger.error({ err }, "pg idle client error"),
  );
  const finance = buildFinance({
    uow: createDrizzleFinanceUnitOfWork(db),
    settings: createDrizzleUserSettingsRepository(db),
    clock: systemClock,
    newId,
    // Both jobs share this hook; the message names the job's area, the error says which.
    onUserError: (err, userId) => logger.error({ err, userId }, "finance job failed for a user"),
  });
  return {
    databaseUrl: env.DATABASE_URL,
    logger,
    fixedIncome: finance.fixedIncome,
    leftovers: finance.leftovers,
    close: () => pool.end(),
  };
}
