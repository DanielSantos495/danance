import { uuidv7 } from "uuidv7";

/**
 * New primary-key value. UUIDv7 puts a millisecond timestamp in the first bits, so ids
 * sort by creation time. That keeps Postgres B-tree indexes append-friendly (random
 * UUIDv4 scatters inserts) while the app, not the database, still owns id generation.
 */
export function newId(): string {
  return uuidv7();
}
