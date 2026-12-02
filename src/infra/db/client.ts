import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";

export type Db = NodePgDatabase<typeof schema>;

/**
 * Creates the Drizzle client plus the pool behind it.
 * A connection pool keeps a few TCP connections to Postgres open and lends them out per
 * query; opening a new connection for every request would be slow, like re-doing a TLS
 * handshake on each fetch.
 */
export function createDb(
  url: string,
  onError: (error: Error) => void = () => {},
): { db: Db; pool: Pool } {
  // connectionTimeoutMillis: give up on a connect attempt after 5s. Without it, attempts
  // to an unreachable (black-holed) host hang forever and slowly exhaust the pool (max 10).
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  // Without a listener, an error on an idle pooled connection (e.g. Postgres restarts)
  // would crash the whole process as an unhandled 'error' event. The caller decides how to
  // report it (the container logs it); the default only keeps the process alive.
  pool.on("error", onError);
  const db = drizzle(pool, { schema, casing: "snake_case" });
  return { db, pool };
}

/**
 * Health probe: true when `SELECT 1` succeeds within `timeoutMs`, false otherwise.
 * Never throws, so a health endpoint can report "database down" instead of a 500.
 */
export async function pingDatabase(pool: Pool, timeoutMs = 2000): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  // Promise.race: whichever settles first wins, so a hung connection attempt cannot
  // hold the health check open past the timeout.
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const query = pool.query("SELECT 1").then(
    () => true,
    () => false,
  );
  try {
    return await Promise.race([query, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
