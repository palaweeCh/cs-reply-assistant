import { BUSINESS_TIME_ZONE } from "../usage/bangkok-time.js";

// Thai calendar (Buddhist era) as shoppers read it: "20 ต.ค. 2569".
const DATE_FORMAT = new Intl.DateTimeFormat("th-TH", { timeZone: BUSINESS_TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
const TIME_FORMAT = new Intl.DateTimeFormat("th-TH", { timeZone: BUSINESS_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const BAHT_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** "20 ต.ค. 2569 เวลา 14:32 น." for an ISO instant. */
export function thaiDateTime(isoInstant: string): string {
  const instant = new Date(isoInstant);
  return `${DATE_FORMAT.format(instant)} เวลา ${TIME_FORMAT.format(instant)} น.`;
}

/** "23 ต.ค. 2569" for a calendar date (YYYY-MM-DD) or an ISO instant, read in Bangkok. */
export function thaiDate(isoDateOrInstant: string): string {
  const instant = /^\d{4}-\d{2}-\d{2}$/.test(isoDateOrInstant)
    ? new Date(`${isoDateOrInstant}T00:00:00+07:00`)
    : new Date(isoDateOrInstant);
  return DATE_FORMAT.format(instant);
}

/** "1,290 บาท". */
export function baht(amount: number): string {
  return `${BAHT_FORMAT.format(amount)} บาท`;
}
