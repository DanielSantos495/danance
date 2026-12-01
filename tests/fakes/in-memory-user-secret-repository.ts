import type {
  SecretMeta,
  UserSecretRepository,
} from "../../src/ports/repositories/user-secret-repository.ts";
import type { EncryptedSecret } from "../../src/ports/secret-vault.ts";

type Row = EncryptedSecret & { last4: string; updatedAt: Date };

/** Fake: keys rows by "userId:provider", mirroring the table's composite primary key. */
export function createInMemoryUserSecretRepository(): UserSecretRepository {
  const rows = new Map<string, Row>();
  const key = (userId: string, provider: string) => `${userId}:${provider}`;
  return {
    async find(userId, provider) {
      return rows.get(key(userId, provider)) ?? null;
    },
    async save(userId, provider, secret, last4) {
      rows.set(key(userId, provider), { ...secret, last4, updatedAt: new Date() });
    },
    async remove(userId, provider) {
      return rows.delete(key(userId, provider));
    },
    async listMeta(userId) {
      const metas: SecretMeta[] = [];
      for (const [k, row] of rows) {
        if (k.startsWith(`${userId}:`)) {
          metas.push({
            provider: k.slice(userId.length + 1) as SecretMeta["provider"],
            last4: row.last4,
            updatedAt: row.updatedAt,
          });
        }
      }
      return metas;
    },
  };
}
