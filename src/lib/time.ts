/** Бизнес-время магазина — Asia/Tomsk (UTC+7, без перехода на летнее время). */
export const SHOP_TZ = "Asia/Tomsk";

const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: SHOP_TZ, hour: "2-digit", minute: "2-digit", hour12: false });

/** Дата YYYY-MM-DD в поясе магазина. */
export function shopDate(d: Date = new Date()): string {
  return dateFmt.format(d);
}

export function shopTime(d: Date = new Date()): string {
  return timeFmt.format(d);
}

/** Смещение пояса магазина в минутах для данного момента (через Intl, без хардкода). */
function tzOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SHOP_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Момент времени для "YYYY-MM-DD" + "HH:MM" по Томску. */
export function shopDateTimeToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  return new Date(guess.getTime() - tzOffsetMinutes(guess) * 60000);
}

/** "YYYY-MM-DD" → Date (полночь UTC) для полей @db.Date. */
export function dateOnly(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Неверная дата");
  return new Date(date + "T00:00:00.000Z");
}

export function dateOnlyToString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = dateOnly(date);
  d.setUTCDate(d.getUTCDate() + days);
  return dateOnlyToString(d);
}

/** ISO-день недели 1..7 для даты YYYY-MM-DD. */
export function isoWeekday(date: string): number {
  const wd = dateOnly(date).getUTCDay();
  return wd === 0 ? 7 : wd;
}

const humanDate = new Intl.DateTimeFormat("ru-RU", { timeZone: "UTC", day: "numeric", month: "long", weekday: "short" });
export function formatDateRu(date: string | Date): string {
  const d = typeof date === "string" ? dateOnly(date) : date;
  return humanDate.format(d);
}

const humanDateTime = new Intl.DateTimeFormat("ru-RU", { timeZone: SHOP_TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function formatDateTimeRu(d: Date): string {
  return humanDateTime.format(d);
}
