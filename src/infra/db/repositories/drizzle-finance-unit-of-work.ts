import { sql } from "drizzle-orm";
import type { FinanceUnitOfWork } from "../../../ports/finance-unit-of-work.ts";
import type { Db } from "../client.ts";
import { createDrizzleFinanceRepositories } from "./drizzle-finance-repositories.ts";

/** The Postgres unit of work: one transaction per write, serialized per user. */
export function createDrizzleFinanceUnitOfWork(db: Db): FinanceUnitOfWork {
  return {
    read: createDrizzleFinanceRepositories(db),
    write(userId, work) {
      return db.transaction(async (tx) => {
        // Advisory lock: a named lock that only our code agrees to respect. The name is a
        // 64-bit hash of the user id; a second transaction for the same user waits here
        // until the first commits or rolls back. "xact" = released automatically at the end
        // of the transaction, so a crash can never leave it stuck. Other users don't wait.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
        return work(createDrizzleFinanceRepositories(tx));
      });
    },
  };
}
