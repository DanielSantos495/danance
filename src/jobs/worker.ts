import { PgBoss } from "pg-boss";

/** Queue of the hourly fixed-income job (spec §7.5). */
export const FIXED_INCOME_QUEUE = "income.fixed";
// Cron syntax "minute hour day month weekday": minute 5 of every hour, in UTC. Every user's
// local 06:00 falls inside some UTC hour, so an hourly run reaches all timezones.
export const FIXED_INCOME_CRON = "5 * * * *";

/** The two log levels the worker uses; pino's logger fits this shape. */
export type JobLogger = {
  info(fields: object, message: string): void;
  error(fields: object, message: string): void;
};

export type WorkerOptions = {
  databaseUrl: string;
  logger: JobLogger;
  handlers: { fixedIncome: () => Promise<void> };
  /** How often idle workers poll for jobs; tests lower it to run faster. */
  pollingIntervalSeconds?: number;
};

/**
 * Starts pg-boss, makes sure the queue and its cron schedule exist, and subscribes the
 * handlers. pg-boss is a job queue that lives in Postgres itself (its own `pgboss` schema),
 * so the app needs no Redis: jobs are rows, and workers claim them with
 * `SELECT ... FOR UPDATE SKIP LOCKED`, so two replicas never run the same job.
 */
export async function startWorker(options: WorkerOptions): Promise<{ stop(): Promise<void> }> {
  const { logger } = options;
  const boss = new PgBoss(options.databaseUrl);
  // Without a listener, an "error" event (e.g. a lost connection) would crash the process.
  boss.on("error", (err) => logger.error({ err }, "pg-boss error"));
  await boss.start();

  // createQueue and schedule are upserts: safe to run on every boot, by every replica.
  await boss.createQueue(FIXED_INCOME_QUEUE);
  await boss.schedule(FIXED_INCOME_QUEUE, FIXED_INCOME_CRON, null, { tz: "UTC" });
  await boss.work(
    FIXED_INCOME_QUEUE,
    { pollingIntervalSeconds: options.pollingIntervalSeconds ?? 2 },
    // A thrown error marks the job failed; pg-boss retries it with its default policy.
    async () => options.handlers.fixedIncome(),
  );
  logger.info({ queues: [FIXED_INCOME_QUEUE] }, "worker started");

  return {
    async stop() {
      // Graceful: wait for running handlers to finish before closing the connections.
      await boss.stop({ graceful: true, timeout: 20_000 });
      logger.info({}, "worker stopped");
    },
  };
}
