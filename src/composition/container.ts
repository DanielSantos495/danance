import { Resend } from "resend";
import { type Auth, createAuth } from "../infra/auth/auth.ts";
import { type Env, getEnv } from "../infra/config/env.ts";
import type { Db } from "../infra/db/client.ts";
import { createDb, pingDatabase } from "../infra/db/client.ts";
import { createOutboxMailer } from "../infra/email/outbox/outbox-mailer.ts";
import { createResendMailer } from "../infra/email/resend/resend-mailer.ts";
import { createLogger, type Logger } from "../infra/logging/logger.ts";
import type { Mailer } from "../ports/mailer.ts";

export interface Container {
  env: Env;
  logger: Logger;
  db: Db;
  mailer: Mailer;
  auth: Auth;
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
  container = { env, logger, db, mailer, auth, pingDatabase: () => pingDatabase(pool) };
  return container;
}
