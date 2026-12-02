import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { account as accountTable, session, user } from "../db/schema/auth.ts";

/**
 * Pre-hijacking defense, run just before Better Auth stores a new account row (from the
 * `account.create.before` database hook), so a failure here aborts the link.
 *
 * When a social account (e.g. Google) attaches to a user whose email was never verified and
 * who has a password (`credential`) account, that password and all sessions are wiped and
 * the email is marked verified. A social-only user is left exactly as Better Auth set it.
 * @returns "neutralized" when it removed unproven access, "noop" otherwise.
 */
// Account pre-hijacking: an attacker signs up with the victim's email and a password they
// know, never verifies, and waits. If the victim later signs in with Google and the accounts
// merge, the attacker's password still opens the victim's account. Google has just proven
// who owns the inbox, so everything created before that proof is revoked.
export async function neutralizeUnverifiedCredentials(
  db: Db,
  account: { userId: string; providerId: string },
): Promise<"noop" | "neutralized"> {
  // A password account is the thing being neutralized, never the trigger.
  if (account.providerId === "credential") return "noop";

  // Transaction: the three writes below commit together or not at all, so a crash halfway
  // can never leave a verified user who still has the attacker's password.
  return db.transaction(async (tx) => {
    // SELECT ... FOR UPDATE locks the user row until commit, so a concurrent request (e.g.
    // the attacker verifying at the same moment) waits instead of racing this check.
    const [row] = await tx
      .select({ emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, account.userId))
      .for("update");
    if (!row || row.emailVerified) return "noop";

    // RETURNING reports which rows the DELETE removed, so one statement both checks and acts.
    const removed = await tx
      .delete(accountTable)
      .where(
        and(eq(accountTable.userId, account.userId), eq(accountTable.providerId, "credential")),
      )
      .returning({ id: accountTable.id });
    // No password to neutralize (e.g. a brand-new Google-only user): keep whatever
    // `emailVerified` Better Auth stored from Google's own claim.
    if (removed.length === 0) return "noop";

    // Deleting the session rows is what logs a device out: its cookie no longer matches.
    await tx.delete(session).where(eq(session.userId, account.userId));
    await tx.update(user).set({ emailVerified: true }).where(eq(user.id, account.userId));
    return "neutralized";
  });
}
