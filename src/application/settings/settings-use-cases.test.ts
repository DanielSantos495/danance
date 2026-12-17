import Decimal from "decimal.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../tests/fakes/fixed-clock.ts";
import { createInMemoryUserSecretRepository } from "../../../tests/fakes/in-memory-user-secret-repository.ts";
import { createInMemoryUserSettingsRepository } from "../../../tests/fakes/in-memory-user-settings-repository.ts";
import { createTestVault } from "../../../tests/fakes/test-vault.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import type { IsoDate } from "../../domain/time/calendar.ts";
import { secretAad } from "./aad.ts";
import {
  createSettingsUseCases,
  InvalidSecretError,
  InvalidSettingsError,
} from "./settings-use-cases.ts";

// Fakes: working in-memory repositories; the vault is the real AES adapter with a test key.
const vault = createTestVault();

// Stand-in for the ledger: only `hasAny` matters to settings (does the user have money yet?).
let ledgerHasEntries = false;
const ledger = { hasAny: async () => ledgerHasEntries };

// 03:00Z on Dec 11 is still Dec 10 in Bogotá: "today" must follow the user's timezone.
let clock = createFixedClock("2026-12-11T03:00:00Z");
let settingsRepo = createInMemoryUserSettingsRepository();
let secretsRepo = createInMemoryUserSecretRepository();
const build = () =>
  createSettingsUseCases({ settings: settingsRepo, secrets: secretsRepo, vault, ledger, clock });
let uc = build();

beforeEach(() => {
  ledgerHasEntries = false;
  clock = createFixedClock("2026-12-11T03:00:00Z");
  settingsRepo = createInMemoryUserSettingsRepository();
  secretsRepo = createInMemoryUserSecretRepository();
  uc = build();
});

describe("settings", () => {
  it("returns defaults for a user without settings", async () => {
    expect(await uc.getSettings("u1")).toEqual(DEFAULT_SETTINGS);
  });

  it("finds no saved settings until the user saves some", async () => {
    expect(await uc.findSettings("u1")).toBeNull();
    await uc.updateSettings("u1", { theme: "dark" });
    expect(await uc.findSettings("u1")).toMatchObject({ theme: "dark" });
  });

  it("merges and persists a valid patch", async () => {
    await uc.updateSettings("u1", {
      fixedIncomeAmount: new Decimal("8000000"),
      fixedIncomeDay: 15,
      fixedIncomeAuto: true,
    });
    expect((await uc.getSettings("u1")).fixedIncomeDay).toBe(15);
  });

  it("stamps fixedIncomeSince on setup, a day change or turning auto on", async () => {
    const since = async () => (await uc.getSettings("u1")).fixedIncomeSince;
    await uc.updateSettings("u1", { fixedIncomeAmount: new Decimal(1000), fixedIncomeDay: 15 });
    expect(await since()).toBe("2026-12-10");

    clock.set("2026-12-12T15:00:00Z");
    await uc.updateSettings("u1", { fixedIncomeAmount: new Decimal(2000) });
    expect(await since()).toBe("2026-12-10");
    await uc.updateSettings("u1", { fixedIncomeAuto: true });
    expect(await since()).toBe("2026-12-12");

    clock.set("2026-12-14T15:00:00Z");
    await uc.updateSettings("u1", { fixedIncomeDay: 20 });
    expect(await since()).toBe("2026-12-14");
    await uc.updateSettings("u1", {
      fixedIncomeAmount: null,
      fixedIncomeDay: null,
      fixedIncomeAuto: false,
    });
    expect(await since()).toBeNull();
  });

  it("ignores a fixedIncomeSince sent in the patch", async () => {
    await uc.updateSettings("u1", {
      fixedIncomeAmount: new Decimal(1000),
      fixedIncomeDay: 15,
      fixedIncomeSince: "2020-01-01" as IsoDate,
    });
    expect((await uc.getSettings("u1")).fixedIncomeSince).toBe("2026-12-10");
  });

  it("rejects an invalid patch and saves nothing", async () => {
    await expect(uc.updateSettings("u1", { fixedIncomeAuto: true })).rejects.toBeInstanceOf(
      InvalidSettingsError,
    );
    expect(await settingsRepo.find("u1")).toBeNull();
  });
});

describe("secrets", () => {
  it("stores a secret encrypted and bound to the user and provider", async () => {
    const meta = await uc.saveSecret("u1", "profit", "  pk_test_ABCDEFGH1234  ");
    expect(meta).toMatchObject({ provider: "profit", last4: "1234" });
    const stored = await secretsRepo.find("u1", "profit");
    expect(Buffer.from(stored!.ciphertext).toString("utf8")).not.toContain("ABCDEFGH");
    expect(vault.decrypt(stored!, secretAad("u1", "profit"))).toBe("pk_test_ABCDEFGH1234");
  });

  it("lists metadata only", async () => {
    await uc.saveSecret("u1", "profit", "pk_test_ABCDEFGH1234");
    const list = await uc.listSecrets("u1");
    expect(Object.keys(list[0]!).sort()).toEqual(["last4", "provider", "updatedAt"]);
  });

  it.each(["short", "has space inside", "x".repeat(513)])(
    "rejects the secret %s",
    async (value) => {
      await expect(uc.saveSecret("u1", "profit", value)).rejects.toBeInstanceOf(InvalidSecretError);
    },
  );

  it("removes a secret", async () => {
    await uc.saveSecret("u1", "profit", "pk_test_ABCDEFGH1234");
    await uc.removeSecret("u1", "profit");
    expect(await uc.listSecrets("u1")).toEqual([]);
  });
});

describe("base currency lock", () => {
  it("refuses to change base currency once the ledger has entries", async () => {
    ledgerHasEntries = true;
    const error = await uc.updateSettings("u1", { baseCurrency: "USD" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidSettingsError);
    expect((error as InvalidSettingsError).issues).toEqual([
      { field: "baseCurrency", code: "locked" },
    ]);
    expect((await uc.getSettings("u1")).baseCurrency).toBe("COP");
  });

  it("allows the change with an empty ledger", async () => {
    await uc.updateSettings("u1", { baseCurrency: "USD" });
    expect((await uc.getSettings("u1")).baseCurrency).toBe("USD");
  });

  it("saving the same currency is fine with entries", async () => {
    ledgerHasEntries = true;
    await uc.updateSettings("u1", { baseCurrency: "COP", theme: "dark" });
    expect((await uc.getSettings("u1")).theme).toBe("dark");
  });
});
