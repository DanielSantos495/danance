import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb } from "../../../../tests/integration/db.ts";
import { createTestUser } from "../../../../tests/integration/users.ts";
import { secretAad } from "../../../application/settings/aad.ts";
import { DEFAULT_SETTINGS } from "../../../domain/settings/settings.ts";
import { createAesGcmVault } from "../../crypto/aes-gcm-vault.ts";
import { user } from "../schema/index.ts";
import { createDrizzleUserSecretRepository } from "./drizzle-user-secret-repository.ts";
import { createDrizzleUserSettingsRepository } from "./drizzle-user-settings-repository.ts";

const vault = createAesGcmVault({
  keys: new Map([[1, new Uint8Array(32).fill(3)]]),
  currentVersion: 1,
});
const settingsRepo = createDrizzleUserSettingsRepository(testDb());
const secretRepo = createDrizzleUserSecretRepository(testDb());

beforeEach(resetDb);

describe("settings and secret repositories", () => {
  it("round-trips settings with exact NUMERIC precision", async () => {
    const a = await createTestUser();
    await settingsRepo.save(a.id, {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal("1234567.8912"),
      fixedIncomeDay: 30,
    });
    expect((await settingsRepo.find(a.id))!.fixedIncomeAmount!.toFixed(4)).toBe("1234567.8912");
  });

  it("lists only users with automatic fixed income", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    await settingsRepo.save(a.id, {
      ...DEFAULT_SETTINGS,
      fixedIncomeAmount: new Decimal(1000),
      fixedIncomeDay: 5,
      fixedIncomeAuto: true,
    });
    await settingsRepo.save(b.id, DEFAULT_SETTINGS);
    const listed = await settingsRepo.listUsersWithAutoFixedIncome();
    expect(listed.map((row) => row.userId)).toEqual([a.id]);
    expect(listed[0]?.settings.fixedIncomeDay).toBe(5);
  });

  it("upserts: a second save replaces the first", async () => {
    const a = await createTestUser();
    await settingsRepo.save(a.id, DEFAULT_SETTINGS);
    await settingsRepo.save(a.id, { ...DEFAULT_SETTINGS, theme: "dark", reviewEveryDays: 7 });
    expect(await settingsRepo.find(a.id)).toMatchObject({ theme: "dark", reviewEveryDays: 7 });
  });

  it("round-trips a secret and upserts it", async () => {
    const a = await createTestUser();
    await secretRepo.save(
      a.id,
      "profit",
      vault.encrypt("pk_test_AAAA1111", secretAad(a.id, "profit")),
      "1111",
    );
    const second = vault.encrypt("pk_test_BBBB2222", secretAad(a.id, "profit"));
    await secretRepo.save(a.id, "profit", second, "2222");
    const found = await secretRepo.find(a.id, "profit");
    expect(found?.last4).toBe("2222");
    expect(vault.decrypt(found!, secretAad(a.id, "profit"))).toBe("pk_test_BBBB2222");
    expect(await secretRepo.listMeta(a.id)).toHaveLength(1);
  });

  it("keeps each user's settings and secrets apart", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    await settingsRepo.save(a.id, { ...DEFAULT_SETTINGS, timezone: "America/Lima" });
    await secretRepo.save(
      a.id,
      "profit",
      vault.encrypt("pk_test_ABCDEFGH1234", secretAad(a.id, "profit")),
      "1234",
    );
    expect(await settingsRepo.find(b.id)).toBeNull();
    expect(await secretRepo.find(b.id, "profit")).toBeNull();
    expect(await secretRepo.listMeta(b.id)).toEqual([]);
    expect(await secretRepo.remove(b.id, "profit")).toBe(false);
    expect(await secretRepo.find(a.id, "profit")).not.toBeNull();
  });

  it("removes a secret and reports it", async () => {
    const a = await createTestUser();
    await secretRepo.save(
      a.id,
      "profit",
      vault.encrypt("pk_test_ABCDEFGH1234", secretAad(a.id, "profit")),
      "1234",
    );
    expect(await secretRepo.remove(a.id, "profit")).toBe(true);
    expect(await secretRepo.find(a.id, "profit")).toBeNull();
  });

  it("deletes settings and secrets with the user", async () => {
    const a = await createTestUser();
    await settingsRepo.save(a.id, DEFAULT_SETTINGS);
    await secretRepo.save(
      a.id,
      "profit",
      vault.encrypt("pk_test_ABCDEFGH1234", secretAad(a.id, "profit")),
      "1234",
    );
    await testDb().delete(user).where(eq(user.id, a.id));
    expect(await settingsRepo.find(a.id)).toBeNull();
    expect(await secretRepo.find(a.id, "profit")).toBeNull();
  });
});
