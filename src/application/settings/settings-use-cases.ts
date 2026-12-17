import type { SecretProvider } from "../../domain/secrets/secret-provider.ts";
import {
  DEFAULT_SETTINGS,
  type SettingsIssue,
  type UserSettings,
  validateSettings,
} from "../../domain/settings/settings.ts";
import { todayIn } from "../../domain/time/calendar.ts";
import type { Clock } from "../../ports/clock.ts";
import type { LedgerRepository } from "../../ports/repositories/ledger-repository.ts";
import type {
  SecretMeta,
  UserSecretRepository,
} from "../../ports/repositories/user-secret-repository.ts";
import type { UserSettingsRepository } from "../../ports/repositories/user-settings-repository.ts";
import type { SecretVault } from "../../ports/secret-vault.ts";
import { secretAad } from "./aad.ts";

export class InvalidSettingsError extends Error {
  constructor(readonly issues: SettingsIssue[]) {
    super("Invalid settings");
    this.name = "InvalidSettingsError";
  }
}

export class InvalidSecretError extends Error {
  constructor() {
    super("Invalid secret");
    this.name = "InvalidSecretError";
  }
}

export interface SettingsUseCases {
  getSettings(userId: string): Promise<UserSettings>;
  /** The settings the user saved, or null when they never saved any (no defaults filled in). */
  findSettings(userId: string): Promise<UserSettings | null>;
  updateSettings(userId: string, patch: Partial<UserSettings>): Promise<UserSettings>;
  listSecrets(userId: string): Promise<SecretMeta[]>;
  saveSecret(userId: string, provider: SecretProvider, value: string): Promise<SecretMeta>;
  removeSecret(userId: string, provider: SecretProvider): Promise<void>;
}

type Deps = {
  settings: UserSettingsRepository;
  secrets: UserSecretRepository;
  vault: SecretVault;
  // `Pick<T, K>` keeps only the listed members of a type: settings needs one question
  // answered by the ledger ("any entries yet?"), so it depends on just that method.
  ledger: Pick<LedgerRepository, "hasAny">;
  clock: Clock;
};

/**
 * The new `fixedIncomeSince`: today when the fixed income starts, moves to another day or
 * turns automatic (each can make a past due date look "new"); unchanged otherwise.
 */
function nextFixedIncomeSince(current: UserSettings, merged: UserSettings, today: string) {
  if (merged.fixedIncomeAmount === null || merged.fixedIncomeDay === null) return null;
  const restarted =
    current.fixedIncomeAmount === null ||
    current.fixedIncomeDay !== merged.fixedIncomeDay ||
    (!current.fixedIncomeAuto && merged.fixedIncomeAuto);
  return restarted ? (today as UserSettings["fixedIncomeSince"]) : current.fixedIncomeSince;
}

const MIN_SECRET_LENGTH = 8;
const MAX_SECRET_LENGTH = 512;

/**
 * Use cases receive their dependencies as arguments (dependency injection), so tests pass
 * in-memory fakes and production passes the Drizzle repositories.
 */
export function createSettingsUseCases(deps: Deps): SettingsUseCases {
  async function getSettings(userId: string): Promise<UserSettings> {
    return (await deps.settings.find(userId)) ?? DEFAULT_SETTINGS;
  }

  return {
    getSettings,
    // `T | null` instead of defaults: callers that must tell "chose system" apart from
    // "never chose" (the theme cookie sync) need to know whether a row exists at all.
    findSettings: (userId) => deps.settings.find(userId),
    async updateSettings(userId, patch) {
      // Merge the patch over what is stored, then validate the WHOLE result: rules like
      // "auto requires an amount" depend on fields the patch may not mention.
      const current = await getSettings(userId);
      const merged = { ...current, ...patch };
      // Never trusted from the patch: the server decides when the setup changed.
      merged.fixedIncomeSince = nextFixedIncomeSince(
        current,
        merged,
        todayIn(merged.timezone, deps.clock.now()),
      );
      const issues = validateSettings(merged);
      // Base-currency lock: once money is recorded, switching COP <-> USD would add pesos
      // and dollars in one SUM, so the change is refused instead of silently mixing them.
      if (merged.baseCurrency !== current.baseCurrency && (await deps.ledger.hasAny(userId))) {
        issues.push({ field: "baseCurrency", code: "locked" });
      }
      if (issues.length > 0) throw new InvalidSettingsError(issues);
      await deps.settings.save(userId, merged);
      return merged;
    },
    listSecrets: (userId) => deps.secrets.listMeta(userId),
    async saveSecret(userId, provider, value) {
      const token = value.trim();
      if (
        token.length < MIN_SECRET_LENGTH ||
        token.length > MAX_SECRET_LENGTH ||
        /\s/.test(token)
      ) {
        throw new InvalidSecretError();
      }
      const last4 = token.slice(-4);
      // Write-only secret: only the ciphertext and a 4-char hint are stored or returned.
      await deps.secrets.save(
        userId,
        provider,
        deps.vault.encrypt(token, secretAad(userId, provider)),
        last4,
      );
      return { provider, last4, updatedAt: new Date() };
    },
    async removeSecret(userId, provider) {
      await deps.secrets.remove(userId, provider);
    },
  };
}
