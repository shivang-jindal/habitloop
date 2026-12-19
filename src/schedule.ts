import type { Schedule } from "./types.ts";
import { weekdayOf } from "./dates.ts";

const DAY_ALIASES: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/** Monday-first display order for weekly schedules. */
export const DISPLAY_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Parse "daily", "weekdays" or "weekly:mon,wed" into a Schedule. Throws on bad input. */
export function parseSchedule(spec: string): Schedule {
  const value = spec.trim().toLowerCase();
  if (value === "daily" || value === "everyday" || value === "every-day") {
    return { kind: "daily" };
  }
  if (value === "weekdays" || value === "weekday") {
    return { kind: "weekdays" };
  }
  if (value === "weekly") {
    throw new Error(`"weekly" needs days, e.g. weekly:mon,wed`);
  }
  if (value.startsWith("weekly:")) {
    const parts = value
      .slice("weekly:".length)
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) throw new Error(`"weekly:" needs at least one day, e.g. weekly:mon`);
    const days = new Set<number>();
    for (const part of parts) {
      const day = DAY_ALIASES[part];
      if (day === undefined) {
        throw new Error(`unknown day "${part}" (use mon, tue, wed, thu, fri, sat, sun)`);
      }
      days.add(day);
    }
    return { kind: "weekly", days: [...days].sort((a, b) => a - b) };
  }
  throw new Error(`unknown schedule "${spec}" (use daily, weekdays or weekly:mon,wed)`);
}

/** Canonical, round-trippable representation: "daily", "weekdays", "weekly:mon,wed". */
export function formatSchedule(schedule: Schedule): string {
  switch (schedule.kind) {
    case "daily":
      return "daily";
    case "weekdays":
      return "weekdays";
    case "weekly": {
      const ordered = [...schedule.days].sort(
        (a, b) => DISPLAY_DAY_ORDER.indexOf(a as never) - DISPLAY_DAY_ORDER.indexOf(b as never),
      );
      return `weekly:${ordered.map((day) => DAY_NAMES[day]).join(",")}`;
    }
  }
}

/** Is the habit due on this local date? */
export function isScheduled(schedule: Schedule, dateKey: string): boolean {
  const day = weekdayOf(dateKey);
  switch (schedule.kind) {
    case "daily":
      return true;
    case "weekdays":
      return day >= 1 && day <= 5;
    case "weekly":
      return schedule.days.includes(day);
  }
}
