import { createAesGcmVault } from "../../src/infra/crypto/aes-gcm-vault.ts";

/**
 * Real AES-GCM vault with a fixed throwaway key. It lives in tests/ because use-case tests
 * under src/application may not import infra (layer rule), but tests/ is outside the check.
 */
export function createTestVault() {
  return createAesGcmVault({ keys: new Map([[1, new Uint8Array(32).fill(7)]]), currentVersion: 1 });
}
