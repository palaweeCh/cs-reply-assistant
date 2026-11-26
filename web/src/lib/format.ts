// Display formatting. Every date is shown in Bangkok time; Thai locale (Buddhist-era years).

const TZ = "Asia/Bangkok";
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // UTC+7, no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;

const numberFmt = new Intl.NumberFormat("th-TH");
const dateFmt = new Intl.DateTimeFormat("th-TH", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatNumber(value: number): string {
  return numberFmt.format(value);
}

/** 0.913 → "91%" (or "91.3%" with digits = 1). */
export function formatPercent(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatDate(value: string | Date): string {
  return dateFmt.format(new Date(value));
}

export function formatTime(value: string | Date): string {
  return timeFmt.format(new Date(value));
}

export function formatDateTime(value: string | Date): string {
  return `${formatDate(value)} ${formatTime(value)}`;
}

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} มิลลิวินาที`;
  return `${(ms / 1000).toFixed(1)} วินาที`;
}

export function formatUsd(value: number): string {
  if (value === 0) return "$0";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

/** The next 00:00 in Bangkok after `now` — when daily question limits reset. */
export function nextBangkokMidnight(now: Date = new Date()): Date {
  const bangkokDay = Math.floor((now.getTime() + BANGKOK_OFFSET_MS) / DAY_MS);
  return new Date((bangkokDay + 1) * DAY_MS - BANGKOK_OFFSET_MS);
}

/** "00:00 น. วันที่ 28 ต.ค. 2569 (เวลาประเทศไทย)" */
export function formatResetTime(at: Date): string {
  return `${formatTime(at)} น. วันที่ ${formatDate(at)} (เวลาประเทศไทย)`;
}
