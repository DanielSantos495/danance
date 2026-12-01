import type { SecretProvider } from "../../domain/secrets/secret-provider.ts";

/**
 * Builds the AAD that binds an encrypted token to its owner and provider.
 * Encrypt and decrypt must use the same value, so build it only through this function.
 */
export function secretAad(userId: string, provider: SecretProvider): string {
  return `${userId}:${provider}`;
}
