import { type Env, getEnv } from "../infra/config/env.ts";
import type { Db } from "../infra/db/client.ts";
import { createDb, pingDatabase } from "../infra/db/client.ts";
import { createLogger, type Logger } from "../infra/logging/logger.ts";

export interface Container {
  env: Env;
  logger: Logger;
  db: Db;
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
  container = { env, logger, db, pingDatabase: () => pingDatabase(pool) };
  return container;
}
