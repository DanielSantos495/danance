// Calendar math for accounting dates. Everything here works on plain calendar fields
// (year, month, day) through Date.UTC, so the server's own timezone never leaks in.

/**
 * A calendar date `YYYY-MM-DD` in the user's timezone, as stored in a Postgres `DATE`.
 */
// Branded type: at runtime it is a plain string, but the fake `__brand` property makes
// TypeScript refuse a random string where an IsoDate is expected. Only parseIsoDate (or the
// functions below) can produce one, so every IsoDate in the app was validated once.
export type IsoDate = string & { readonly __brand: "IsoDate" };

/** A month `YYYY-MM`: the unit of budgets, history pages and fixed incomes. */
export type Period = string & { readonly __brand: "Period" };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PERIOD = /^(\d{4})-(\d{2})$/;

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

function fromUtc(date: Date): IsoDate {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` as IsoDate;
}

/** Days in a month; `month` is 1–12. */
function monthLength(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Parses `YYYY-MM-DD`; returns null for malformed or impossible dates (2026-02-30). */
export function parseIsoDate(text: string): IsoDate | null {
  const match = ISO_DATE.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > monthLength(year, month)) return null;
  return text as IsoDate;
}

/** Parses `YYYY-MM`; returns null otherwise. */
export function parsePeriod(text: string): Period | null {
  const match = PERIOD.exec(text);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return text as Period;
}

// Intl.DateTimeFormat with `timeZone` converts an instant into wall-clock fields for any
// IANA zone; formatToParts hands them back as pieces instead of a locale-formatted string.
function zonedParts(timezone: string, now: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/** The calendar date at instant `now` in `timezone`. */
export function todayIn(timezone: string, now: Date): IsoDate {
  const parts = zonedParts(timezone, now);
  return `${parts.year}-${parts.month}-${parts.day}` as IsoDate;
}

/** The hour (0–23) at instant `now` in `timezone`. */
export function localHourIn(timezone: string, now: Date): number {
  return Number(zonedParts(timezone, now).hour);
}

export function periodOf(date: IsoDate): Period {
  return date.slice(0, 7) as Period;
}

function splitPeriod(period: Period): [number, number] {
  return [Number(period.slice(0, 4)), Number(period.slice(5, 7))];
}

export function previousPeriod(period: Period): Period {
  const [year, month] = splitPeriod(period);
  return (month === 1 ? `${pad(year - 1, 4)}-12` : `${pad(year, 4)}-${pad(month - 1)}`) as Period;
}

export function nextPeriod(period: Period): Period {
  const [year, month] = splitPeriod(period);
  return (month === 12 ? `${pad(year + 1, 4)}-01` : `${pad(year, 4)}-${pad(month + 1)}`) as Period;
}

export function daysInPeriod(period: Period): number {
  return monthLength(...splitPeriod(period));
}

/** First and last day of the month, both inclusive. */
export function periodRange(period: Period): { from: IsoDate; to: IsoDate } {
  return {
    from: `${period}-01` as IsoDate,
    to: `${period}-${pad(daysInPeriod(period))}` as IsoDate,
  };
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  // Date.UTC normalizes overflow: day 32 of December becomes January 1 of the next year.
  return fromUtc(new Date(Date.UTC(year, month - 1, day + days)));
}

/** The fixed income's date in `period`, with `day` clamped to the month's last day. */
export function fixedIncomeDate(period: Period, day: number): IsoDate {
  return `${period}-${pad(Math.min(day, daysInPeriod(period)))}` as IsoDate;
}
