import type { Clock } from "./clock.ts";

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
export const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** YYYY-MM-DD for a Date, using the machine's local timezone. */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Today's local date key according to an injected clock. */
export function todayKey(clock: Clock): string {
  return localDateKey(clock.now());
}

/** A date key as a UTC-midnight Date. Calendar maths must not shift with DST. */
export function parseDateKey(key: string): Date {
  const match = DATE_KEY_RE.exec(key);
  if (!match) throw new Error(`invalid date: "${key}" (expected YYYY-MM-DD)`);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function formatDateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** True for a real calendar date: correct shape and no rollover (2026-02-30 is rejected). */
export function isValidDateKey(key: string): boolean {
  if (!DATE_KEY_RE.test(key)) return false;
  return formatDateKey(parseDateKey(key)) === key;
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDateKey(date);
}

/** 0 = Sunday .. 6 = Saturday. */
export function weekdayOf(key: string): number {
  return parseDateKey(key).getUTCDay();
}

/** Whole days from `a` to `b`; positive when `b` is later. */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDateKey(b).getTime() - parseDateKey(a).getTime()) / MS_PER_DAY);
}

export function monthOf(key: string): string {
  return key.slice(0, 7);
}

export function isValidMonth(month: string): boolean {
  const match = MONTH_KEY_RE.exec(month);
  if (!match) return false;
  const value = Number(match[2]);
  return value >= 1 && value <= 12;
}

/** First and last date of a YYYY-MM month. */
export function monthBounds(month: string): { start: string; end: string } {
  if (!isValidMonth(month)) throw new Error(`invalid month: "${month}" (expected YYYY-MM)`);
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, monthNumber, 0));
  return { start: `${month}-01`, end: formatDateKey(last) };
}

/** Resolve user input: YYYY-MM-DD, "today" or "yesterday". */
export function resolveDateInput(input: string, today: string): string {
  const value = input.trim().toLowerCase();
  if (value === "today") return today;
  if (value === "yesterday") return addDays(today, -1);
  if (!isValidDateKey(value)) {
    throw new Error(`invalid date: "${input}" (expected YYYY-MM-DD, "today" or "yesterday")`);
  }
  return value;
}

/** "Sat Dec 19, 2026" - stable across locales. */
export function formatLongDate(key: string): string {
  const date = parseDateKey(key);
  return `${WEEKDAY_SHORT[date.getUTCDay()]} ${MONTH_LONG[date.getUTCMonth()].slice(0, 3)} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** Every date key in [start, end], inclusive. */
export function dateRange(start: string, end: string): string[] {
  const keys: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) keys.push(cursor);
  return keys;
}
