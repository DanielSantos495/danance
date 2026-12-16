import type { BaseCurrency } from "../../domain/money/money.ts";
import { DEFAULT_SETTINGS } from "../../domain/settings/settings.ts";
import { type IsoDate, localHourIn, todayIn } from "../../domain/time/calendar.ts";
import type { Clock } from "../../ports/clock.ts";
import type { UserSettingsRepository } from "../../ports/repositories/user-settings-repository.ts";

export type UserCalendar = {
  currency: BaseCurrency;
  timezone: string;
  today: IsoDate;
  localHour: number;
};

/** The user's currency plus "today" and the hour in their timezone, from the injected clock. */
export async function userCalendar(
  settings: UserSettingsRepository,
  clock: Clock,
  userId: string,
): Promise<UserCalendar> {
  const saved = (await settings.find(userId)) ?? DEFAULT_SETTINGS;
  const now = clock.now();
  return {
    currency: saved.baseCurrency,
    timezone: saved.timezone,
    today: todayIn(saved.timezone, now),
    localHour: localHourIn(saved.timezone, now),
  };
}
