import { describe, expect, it } from "vitest";
import { SecretDecryptionError } from "../../ports/secret-vault.ts";
import { createAesGcmVault } from "./aes-gcm-vault.ts";

const k1 = new Uint8Array(32).fill(1);
const k2 = new Uint8Array(32).fill(2);
const vault = createAesGcmVault({ keys: new Map([[1, k1]]), currentVersion: 1 });

describe("createAesGcmVault", () => {
  it("round-trips with the same AAD", () => {
    const s = vault.encrypt("pk_live_123456", "u1:profit");
    expect(vault.decrypt(s, "u1:profit")).toBe("pk_live_123456");
    expect(s.keyVersion).toBe(1);
    expect(s.iv).toHaveLength(12);
    expect(s.authTag).toHaveLength(16);
  });

  it("uses a fresh IV for every encryption", () => {
    const a = vault.encrypt("same", "u1:profit");
    const b = vault.encrypt("same", "u1:profit");
    expect(Buffer.from(a.iv).equals(Buffer.from(b.iv))).toBe(false);
  });

  it("refuses another user's or another provider's AAD", () => {
    const s = vault.encrypt("pk_live_123456", "u1:profit");
    expect(() => vault.decrypt(s, "u2:profit")).toThrow(SecretDecryptionError);
    expect(() => vault.decrypt(s, "u1:anthropic")).toThrow(SecretDecryptionError);
  });

  it("refuses a tampered ciphertext", () => {
    const s = vault.encrypt("pk_live_123456", "u1:profit");
    const tampered = { ...s, ciphertext: s.ciphertext.map((b, i) => (i === 0 ? b ^ 1 : b)) };
    expect(() => vault.decrypt(tampered, "u1:profit")).toThrow(SecretDecryptionError);
  });

  it("refuses an unknown key version", () => {
    const s = vault.encrypt("x".repeat(10), "a");
    expect(() => vault.decrypt({ ...s, keyVersion: 9 }, "a")).toThrow(SecretDecryptionError);
  });

  it("rejects keys that are not 32 bytes", () => {
    expect(() =>
      createAesGcmVault({ keys: new Map([[1, new Uint8Array(16)]]), currentVersion: 1 }),
    ).toThrow();
  });

  it("rejects a current version that has no key", () => {
    expect(() => createAesGcmVault({ keys: new Map([[1, k1]]), currentVersion: 2 })).toThrow();
  });

  it("decrypts old versions after a rotation and encrypts with the new one", () => {
    const old = createAesGcmVault({ keys: new Map([[1, k1]]), currentVersion: 1 }).encrypt(
      "token-1234",
      "a",
    );
    const rotated = createAesGcmVault({
      keys: new Map([
        [1, k1],
        [2, k2],
      ]),
      currentVersion: 2,
    });
    expect(rotated.decrypt(old, "a")).toBe("token-1234");
    expect(rotated.encrypt("token-1234", "a").keyVersion).toBe(2);
  });

  it("never leaks plaintext, AAD or key bytes in the error message", () => {
    const s = vault.encrypt("super-secret-token", "u1:profit");
    try {
      vault.decrypt(s, "u2:profit");
      throw new Error("expected decrypt to throw");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain("super-secret-token");
      expect(message).not.toContain("u2:profit");
      expect(message).not.toContain("u1:profit");
    }
  });
});
