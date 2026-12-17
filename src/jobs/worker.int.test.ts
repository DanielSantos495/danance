import { PgBoss } from "pg-boss";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL } from "../../tests/integration/env.ts";
import { FIXED_INCOME_QUEUE, MONTH_CLOSE_QUEUE, startWorker } from "./worker.ts";

const silent = { info: () => {}, error: () => {} };
let cleanup: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const fn of cleanup.reverse()) await fn();
  cleanup = [];
});

async function waitFor(check: () => boolean, timeoutMs = 10_000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe("worker", () => {
  it("schedules both queues and runs their handlers", async () => {
    let calls = 0;
    let closes = 0;
    const worker = await startWorker({
      databaseUrl: TEST_DATABASE_URL,
      logger: silent,
      handlers: {
        fixedIncome: async () => {
          calls += 1;
        },
        monthClose: async () => {
          closes += 1;
        },
      },
      pollingIntervalSeconds: 0.5,
    });
    cleanup.push(() => worker.stop());

    // A second client on the same database plays the role of "someone else" inspecting
    // pg-boss's tables, exactly as another worker replica would see them.
    const inspector = new PgBoss(TEST_DATABASE_URL);
    await inspector.start();
    cleanup.push(() => inspector.stop({ graceful: false }));

    const schedules = await inspector.getSchedules(FIXED_INCOME_QUEUE);
    expect(schedules.map((s) => s.cron)).toEqual(["5 * * * *"]);
    expect((await inspector.getSchedules(MONTH_CLOSE_QUEUE)).map((s) => s.cron)).toEqual([
      "35 * * * *",
    ]);
    await inspector.send(FIXED_INCOME_QUEUE);
    await inspector.send(MONTH_CLOSE_QUEUE);
    await waitFor(() => calls > 0 && closes > 0);
    expect([calls, closes]).toEqual([1, 1]);
  });
});
