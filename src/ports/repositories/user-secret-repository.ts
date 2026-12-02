import type { SecretProvider } from "../../domain/secrets/secret-provider.ts";
import type { EncryptedSecret } from "../secret-vault.ts";

/** What the UI may know about a stored secret: never the value, only a hint. */
export type SecretMeta = { provider: SecretProvider; last4: string; updatedAt: Date };

export interface UserSecretRepository {
  find(
    userId: string,
    provider: SecretProvider,
  ): Promise<(EncryptedSecret & { last4: string; updatedAt: Date }) | null>;
  /** Upsert by (userId, provider): saving again replaces the old token. */
  save(
    userId: string,
    provider: SecretProvider,
    secret: EncryptedSecret,
    last4: string,
  ): Promise<void>;
  /** Resolves true when a row was deleted, false when there was nothing to delete. */
  remove(userId: string, provider: SecretProvider): Promise<boolean>;
  listMeta(userId: string): Promise<SecretMeta[]>;
}
