import type { Habit } from "./types.ts";
import { addDays, localDateKey, weekdayOf } from "./dates.ts";
import { isScheduled } from "./schedule.ts";

export interface HabitStats {
  current: number;
  longest: number;
  completed: number; // scheduled days completed
  due: number; // scheduled days from creation through today
  completionRate: number; // 0..1
  bestWeekday: { weekday: number; count: number } | null;
  totalCompletedDays: number; // completed entries, including backfills and off-days
}

/** A day counts as complete only when the recorded count reaches the entry's target. */
export function isCompletedOn(habit: Habit, dateKey: string): boolean {
  const entry = habit.entries[dateKey];
  return entry !== undefined && entry.count >= entry.target;
}

/** Local date the habit was created - stats never reach before this. */
export function firstDay(habit: Habit): string {
  return localDateKey(new Date(habit.createdAt));
}

/**
 * Consecutive scheduled days completed, counting back from today.
 * Unscheduled days are skipped rather than breaking the streak, and an
 * unfinished today does not break it yet - the day is not over.
 */
export function currentStreak(habit: Habit, today: string): number {
  const start = firstDay(habit);
  if (today < start) return 0;
  let cursor = today;
  if (isScheduled(habit.schedule, cursor) && !isCompletedOn(habit, cursor)) {
    cursor = addDays(cursor, -1);
  }
  let streak = 0;
  while (cursor >= start) {
    if (!isScheduled(habit.schedule, cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (!isCompletedOn(habit, cursor)) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Best run of consecutive scheduled days ever completed. */
export function longestStreak(habit: Habit, today: string): number {
  const start = firstDay(habit);
  if (start > today) return 0;
  let best = 0;
  let run = 0;
  for (let cursor = start; cursor <= today; cursor = addDays(cursor, 1)) {
    if (!isScheduled(habit.schedule, cursor)) continue;
    if (isCompletedOn(habit, cursor)) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

export function computeStats(habit: Habit, today: string): HabitStats {
  const start = firstDay(habit);
  let completed = 0;
  let due = 0;
  if (start <= today) {
    for (let cursor = start; cursor <= today; cursor = addDays(cursor, 1)) {
      if (!isScheduled(habit.schedule, cursor)) continue;
      due += 1;
      if (isCompletedOn(habit, cursor)) completed += 1;
    }
  }

  const byWeekday = new Map<number, number>();
  let totalCompletedDays = 0;
  for (const [date, entry] of Object.entries(habit.entries)) {
    if (entry.count < entry.target) continue;
    totalCompletedDays += 1;
    const day = weekdayOf(date);
    byWeekday.set(day, (byWeekday.get(day) ?? 0) + 1);
  }

  let bestWeekday: HabitStats["bestWeekday"] = null;
  for (const [weekday, count] of [...byWeekday.entries()].sort(
    (a, b) => b[1] - a[1] || a[0] - b[0],
  )) {
    bestWeekday = { weekday, count };
    break;
  }

  return {
    current: currentStreak(habit, today),
    longest: longestStreak(habit, today),
    completed,
    due,
    completionRate: due === 0 ? 0 : completed / due,
    bestWeekday,
    totalCompletedDays,
  };
}
