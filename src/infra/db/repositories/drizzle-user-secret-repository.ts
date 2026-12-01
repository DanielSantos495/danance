import { and, eq } from "drizzle-orm";
import type { SecretProvider } from "../../../domain/secrets/secret-provider.ts";
import type { UserSecretRepository } from "../../../ports/repositories/user-secret-repository.ts";
import type { Db } from "../client.ts";
import { userSecret } from "../schema/settings.ts";

/** Adapter: every query filters by userId AND provider, so rows never cross tenants. */
export function createDrizzleUserSecretRepository(db: Db): UserSecretRepository {
  const owned = (userId: string, provider: SecretProvider) =>
    and(eq(userSecret.userId, userId), eq(userSecret.provider, provider));

  return {
    async find(userId, provider) {
      const [row] = await db.select().from(userSecret).where(owned(userId, provider));
      if (!row) return null;
      return {
        ciphertext: row.ciphertext,
        iv: row.iv,
        authTag: row.authTag,
        keyVersion: row.keyVersion,
        last4: row.last4,
        updatedAt: row.updatedAt,
      };
    },
    async save(userId, provider, secret, last4) {
      const values = {
        ciphertext: secret.ciphertext,
        iv: secret.iv,
        authTag: secret.authTag,
        keyVersion: secret.keyVersion,
        last4,
        updatedAt: new Date(),
      };
      await db
        .insert(userSecret)
        .values({ userId, provider, ...values })
        .onConflictDoUpdate({ target: [userSecret.userId, userSecret.provider], set: values });
    },
    async remove(userId, provider) {
      const deleted = await db
        .delete(userSecret)
        .where(owned(userId, provider))
        .returning({ provider: userSecret.provider });
      return deleted.length > 0;
    },
    async listMeta(userId) {
      const rows = await db
        .select({
          provider: userSecret.provider,
          last4: userSecret.last4,
          updatedAt: userSecret.updatedAt,
        })
        .from(userSecret)
        .where(eq(userSecret.userId, userId));
      return rows.map((r) => ({ ...r, provider: r.provider as SecretProvider }));
    },
  };
}
