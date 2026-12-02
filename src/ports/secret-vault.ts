/** Encrypted token as stored in the database; every field is needed to decrypt it. */
export type EncryptedSecret = {
  ciphertext: Uint8Array;
  // IV (nonce): random per encryption, not secret, but must never repeat with the same key.
  iv: Uint8Array;
  // GCM authentication tag: proves the ciphertext and AAD were not modified.
  authTag: Uint8Array;
  // Which key encrypted this row, so old rows stay readable after a key rotation.
  keyVersion: number;
};

// Declared in the port (not the adapter) so use cases can catch it without importing infra.
/** Thrown for any decryption failure. The message never contains plaintext, AAD or keys. */
export class SecretDecryptionError extends Error {
  constructor() {
    super("Secret could not be decrypted");
    this.name = "SecretDecryptionError";
  }
}

// Port: the app depends on this interface, not on node:crypto, so tests can use a fake.
export interface SecretVault {
  encrypt(plaintext: string, aad: string): EncryptedSecret;
  decrypt(secret: EncryptedSecret, aad: string): string;
}
