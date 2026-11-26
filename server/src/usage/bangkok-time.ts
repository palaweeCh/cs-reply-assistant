/**
 * Business calendar: days and months are counted in Asia/Bangkok, never in the server's zone.
 * Thailand is UTC+7 all year (no daylight saving), so a fixed offset is exact.
 */
export const BUSINESS_TIME_ZONE = "Asia/Bangkok";
const BANGKOK_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_SECOND = 1000;

/** Calendar date in Bangkok as YYYY-MM-DD. */
export function bangkokDay(now: Date): string {
  return new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant of the next 00:00 in Bangkok after `now`. */
export function nextBangkokMidnight(now: Date): Date {
  const local = new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS);
  const nextLocalMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(nextLocalMidnight - BANGKOK_UTC_OFFSET_MS);
}

/** The instant the current Bangkok calendar month started. */
export function bangkokMonthStart(now: Date): Date {
  const local = new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BANGKOK_UTC_OFFSET_MS);
}

/** The instant the next Bangkok calendar month starts. */
export function nextBangkokMonthStart(now: Date): Date {
  const local = new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - BANGKOK_UTC_OFFSET_MS);
}

/** Whole seconds from `now` until `later`, at least 1 (for Retry-After). */
export function secondsUntil(now: Date, later: Date): number {
  return Math.max(1, Math.ceil((later.getTime() - now.getTime()) / MS_PER_SECOND));
}

/** The instant the current Bangkok calendar day started. */
export function bangkokDayStart(now: Date): Date {
  const local = new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BANGKOK_UTC_OFFSET_MS);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Number of days in the current Bangkok calendar month (28–31). */
export function daysInBangkokMonth(now: Date): number {
  return Math.round((nextBangkokMonthStart(now).getTime() - bangkokMonthStart(now).getTime()) / MS_PER_DAY);
}
