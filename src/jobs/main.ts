import { buildJobContainer } from "../composition/job-container.ts";
import { fixedIncomeJob } from "./fixed-income-job.ts";
import { monthCloseJob } from "./month-close-job.ts";
import { startWorker } from "./worker.ts";

// Entry point of the worker process (`node build/worker/worker.js`), a second Railway
// service running the same image as the web app.
const container = buildJobContainer();
const worker = await startWorker({
  databaseUrl: container.databaseUrl,
  logger: container.logger,
  handlers: {
    fixedIncome: fixedIncomeJob(container.fixedIncome, container.logger),
    monthClose: monthCloseJob(container.leftovers, container.logger),
  },
});

// SIGTERM is what Railway (and Docker) send before stopping a container. Finishing the
// current job and closing connections first means a deploy never cuts a job in half.
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  container.logger.info({ signal }, "worker shutting down");
  await worker.stop();
  await container.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
