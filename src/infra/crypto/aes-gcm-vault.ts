import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  type EncryptedSecret,
  SecretDecryptionError,
  type SecretVault,
} from "../../ports/secret-vault.ts";

const KEY_BYTES = 32; // AES-256
const IV_BYTES = 12; // 96-bit IV is the size GCM is designed for
const TAG_BYTES = 16;

type VaultConfig = {
  // Key versioning: new data uses `currentVersion`, old rows keep decrypting with their own key.
  keys: ReadonlyMap<number, Uint8Array>;
  currentVersion: number;
};

/** Adapter: implements the SecretVault port with AES-256-GCM from node:crypto. */
export function createAesGcmVault(config: VaultConfig): SecretVault {
  for (const key of config.keys.values()) {
    if (key.length !== KEY_BYTES) throw new Error("Encryption keys must be 32 bytes");
  }
  const currentKey = config.keys.get(config.currentVersion);
  if (!currentKey) throw new Error("No encryption key for the current version");

  return {
    encrypt(plaintext, aad) {
      // Reusing an IV with the same key breaks GCM's confidentiality, so draw a fresh one each time.
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", currentKey, iv);
      // AAD (additional authenticated data): mixed into the tag but not encrypted. Copy this
      // ciphertext to another user's row and decryption fails.
      cipher.setAAD(Buffer.from(aad, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      return {
        ciphertext: new Uint8Array(ciphertext),
        iv: new Uint8Array(iv),
        authTag: new Uint8Array(cipher.getAuthTag()),
        keyVersion: config.currentVersion,
      } satisfies EncryptedSecret;
    },

    decrypt(secret, aad) {
      const key = config.keys.get(secret.keyVersion);
      if (!key) throw new SecretDecryptionError();
      try {
        if (secret.iv.length !== IV_BYTES || secret.authTag.length !== TAG_BYTES) {
          throw new Error("bad shape");
        }
        const decipher = createDecipheriv("aes-256-gcm", key, secret.iv);
        decipher.setAAD(Buffer.from(aad, "utf8"));
        decipher.setAuthTag(secret.authTag);
        // final() verifies the auth tag and throws on tampering or wrong AAD.
        const plain = Buffer.concat([decipher.update(secret.ciphertext), decipher.final()]);
        return plain.toString("utf8");
      } catch {
        // Deliberately drop the original error: it must not carry data into logs.
        throw new SecretDecryptionError();
      }
    },
  };
}
