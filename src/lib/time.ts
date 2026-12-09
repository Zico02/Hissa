/**
 * All wall-clock maths for Africa/Casablanca.
 * Morocco is on UTC+1 most of the year and moves to UTC+0 during Ramadan, so the
 * offset is never hard-coded: it is always looked up for the instant in question.
 */
export const TZ = "Africa/Casablanca";

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

function parts(d: Date) {
  const p: Record<string, string> = {};
  for (const x of partsFmt.formatToParts(d)) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** Minutes that Casablanca local time is ahead of UTC at instant `d` (60 normally, 0 in Ramadan). */
export function tzOffsetMinutes(d: Date): number {
  const p = parts(d);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** "2027-02-10" + "18:00" (Casablanca wall clock) -> the UTC instant. */
export function zonedToUtc(ymd: string, hm: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let res = guess - tzOffsetMinutes(new Date(guess)) * 60000;
  const off2 = tzOffsetMinutes(new Date(res));
  if (guess - off2 * 60000 !== res) res = guess - off2 * 60000;
  return new Date(res);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function localYmd(d: Date): string {
  const p = parts(d);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
export function localHm(d: Date): string {
  const p = parts(d);
  return `${pad(p.h)}:${pad(p.mi)}`;
}
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** 0 = Sunday … 6 = Saturday */
export function weekdayOfYmd(ymd: string): number {
  return new Date(ymd + "T12:00:00Z").getUTCDay();
}
export const startOfLocalDay = (ymd: string) => zonedToUtc(ymd, "00:00");
/** Monday of the week containing ymd. */
export function weekStartYmd(ymd: string): string {
  return addDaysYmd(ymd, -((weekdayOfYmd(ymd) + 6) % 7));
}
export function monthRange(now: Date): { from: Date; to: Date; ymd: string } {
  const ymd = localYmd(now).slice(0, 8) + "01";
  const [y, m] = ymd.split("-").map(Number);
  const next = `${m === 12 ? y + 1 : y}-${pad(m === 12 ? 1 : m + 1)}-01`;
  return { from: startOfLocalDay(ymd), to: startOfLocalDay(next), ymd };
}
export const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isHm = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const hmToMin = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
export const minToHm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

const intlLocale = (l: string) => (l === "ar" ? "ar-MA" : l === "en" ? "en-GB" : "fr-MA");

export function fmtTime(d: Date): string {
  return localHm(d);
}
export function fmtDate(d: Date, locale: string, style: "long" | "short" | "weekday" | "full" = "long"): string {
  const opts: Intl.DateTimeFormatOptions =
    style === "long" ? { weekday: "long", day: "numeric", month: "long" }
    : style === "short" ? { day: "numeric", month: "short" }
    : style === "full" ? { day: "numeric", month: "short", year: "numeric" }
    : { weekday: "short" };
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, numberingSystem: "latn", ...opts }).format(d);
}
export function fmtMonth(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: TZ, numberingSystem: "latn", month: "long", year: "numeric" }).format(d);
}
