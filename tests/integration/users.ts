import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { asc, count, eq } from "drizzle-orm";
import { newId } from "../../src/infra/db/id.ts";
import { account, session, user } from "../../src/infra/db/schema/index.ts";
import { testDb } from "./db.ts";

/** Password stored for users built with `withPassword: true`. */
export const TEST_USER_PASSWORD = "test-password-123";

/**
 * Fixture: inserts a user straight into the database (skipping sign-up, captcha and email)
 * so a test can start from exactly the state it needs.
 */
export async function createTestUser(
  options: { emailVerified?: boolean; withPassword?: boolean; withSession?: boolean } = {},
): Promise<{ id: string; email: string }> {
  const db = testDb();
  const id = newId();
  const email = `user-${id}@example.com`;
  await db.insert(user).values({
    id,
    name: "Test User",
    email,
    emailVerified: options.emailVerified ?? false,
  });
  if (options.withPassword) {
    // Better Auth's own hasher (scrypt), so the stored hash is one sign-in can verify.
    await db.insert(account).values({
      id: newId(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(TEST_USER_PASSWORD),
    });
  }
  if (options.withSession) {
    await db.insert(session).values({
      id: newId(),
      userId: id,
      token: randomBytes(24).toString("hex"),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  }
  return { id, email };
}

/** Inserts a linked OAuth account (e.g. Google) for an existing user. */
export async function insertAccount(input: { userId: string; providerId: string }) {
  await testDb()
    .insert(account)
    .values({ id: newId(), accountId: `${input.providerId}-${newId()}`, ...input });
}

export async function findUser(id: string) {
  const [row] = await testDb().select().from(user).where(eq(user.id, id));
  return row;
}

export async function findUserByEmail(email: string) {
  const [row] = await testDb().select().from(user).where(eq(user.email, email));
  return row;
}

export async function countUsers(): Promise<number> {
  const [row] = await testDb().select({ n: count() }).from(user);
  return row?.n ?? 0;
}

export async function countSessions(userId: string): Promise<number> {
  const [row] = await testDb()
    .select({ n: count() })
    .from(session)
    .where(eq(session.userId, userId));
  return row?.n ?? 0;
}

export async function providerIdsOf(userId: string): Promise<string[]> {
  const rows = await testDb()
    .select({ providerId: account.providerId })
    .from(account)
    .where(eq(account.userId, userId))
    .orderBy(asc(account.providerId));
  return rows.map((row) => row.providerId);
}
