import { eq } from "drizzle-orm";
import { buildJobContainer } from "../../../src/composition/job-container.ts";
import { createDb } from "../../../src/infra/db/client.ts";
import { user } from "../../../src/infra/db/schema/index.ts";

/**
 * Runs the month close for ONE user, as the hourly `month.close` job would. Tests run in
 * parallel, so closing every user could write another test's month_close row before that
 * test registered its last-month income (and its card would never appear).
 * Playwright's config already loaded `.env.e2e`, so both clients reach the e2e database.
 */
export async function closeMonthFor(email: string): Promise<void> {
  const container = buildJobContainer();
  const { db, pool } = createDb(container.databaseUrl);
  try {
    const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!row) throw new Error(`no user with email ${email}`);
    await container.leftovers.closeDueMonth(row.id);
  } finally {
    await pool.end();
    await container.close();
  }
}
