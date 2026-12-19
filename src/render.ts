import type { Database, Habit } from "./types.ts";
import {
  MONTH_LONG,
  WEEKDAY_SHORT,
  addDays,
  formatLongDate,
  localDateKey,
  monthBounds,
  weekdayOf,
} from "./dates.ts";
import { formatSchedule, isScheduled } from "./schedule.ts";
import { computeStats } from "./streaks.ts";
import { csvField, padEnd, progressBar, streakFlame, textLength, truncate } from "./format.ts";

const EMPTY_HINT = [
  "No habits yet. Add one with:",
  '  habitloop add "Read 20 pages"',
];

function nameColumn(habits: Habit[], max: number): number {
  return Math.min(max, Math.max(6, ...habits.map((habit) => textLength(habit.name))));
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function rateCell(rate: number, due: number): string {
  return due === 0 ? "-" : `${Math.round(rate * 100)}%`;
}

/** Today's habits with checkbox, progress and streak. */
export function renderList(habits: Habit[], today: string): string[] {
  if (habits.length === 0) return [...EMPTY_HINT];
  const width = nameColumn(habits, 30);
  const lines = [`Today, ${formatLongDate(today)}`, ""];
  for (const habit of habits) {
    const name = padEnd(truncate(habit.name, width), width);
    if (!isScheduled(habit.schedule, today)) {
      lines.push(`[-] ${name}  not scheduled today`);
      continue;
    }
    const entry = habit.entries[today];
    const target = entry?.target ?? habit.target;
    const count = entry?.count ?? 0;
    const box = count >= target ? "[x]" : count > 0 ? "[~]" : "[ ]";
    const bar = target > 1 ? `  ${progressBar(count, target)}` : "";
    lines.push(`${box} ${name}${bar}  ${streakFlame(computeStats(habit, today).current)}`);
  }
  const due = habits.filter((habit) => isScheduled(habit.schedule, today));
  const done = due.filter((habit) => {
    const entry = habit.entries[today];
    return entry !== undefined && entry.count >= entry.target;
  }).length;
  lines.push("");
  lines.push(due.length === 0 ? "No habits scheduled today." : `${done}/${due.length} done today`);
  return lines;
}

/** Grid of the last 7 days, ending today. */
export function renderWeek(habits: Habit[], today: string): string[] {
  if (habits.length === 0) return [...EMPTY_HINT];
  const days = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6));
  const width = nameColumn(habits, 24);
  const lines = [
    `Last 7 days (${days[0]} .. ${days[6]})`,
    "",
    `${padEnd("Habit", width)}  ${days.map((day) => WEEKDAY_SHORT[weekdayOf(day)]).join(" ")}`,
    `${" ".repeat(width)}  ${days
      .map((day) => `${String(Number(day.slice(8, 10))).padStart(2)}${day === today ? "*" : " "}`)
      .join(" ")}`,
  ];
  for (const habit of habits) {
    const createdOn = localDateKey(new Date(habit.createdAt));
    const cells = days.map((day) => {
      if (day < createdOn) return "[.]";
      if (!isScheduled(habit.schedule, day)) return "[-]";
      const entry = habit.entries[day];
      if (entry && entry.count >= entry.target) return "[x]";
      if (entry && entry.count > 0) return "[~]";
      return "[ ]";
    });
    lines.push(`${padEnd(truncate(habit.name, width), width)}  ${cells.join(" ")}`);
  }
  lines.push("");
  lines.push("[x] done  [~] partial  [ ] missed  [-] not scheduled  [.] not created yet");
  return lines;
}

/** One-line-per-habit stats table. */
export function renderStatsTable(habits: Habit[], today: string): string[] {
  if (habits.length === 0) return [...EMPTY_HINT];
  const width = nameColumn(habits, 24);
  const lines = [
    `${padEnd("Habit", width)}  ${padEnd("ID", 4)}  ${padEnd("Streak", 8)}  ${padEnd("Best", 5)}  Rate`,
  ];
  for (const habit of habits) {
    const stats = computeStats(habit, today);
    lines.push(
      `${padEnd(truncate(habit.name, width), width)}  ${padEnd(habit.id, 4)}  ${padEnd(streakFlame(stats.current), 8)}  ${padEnd(`${stats.longest}d`, 5)}  ${rateCell(stats.completionRate, stats.due)}`,
    );
  }
  return lines;
}

/** Detail view for one habit. */
export function renderHabitStats(habit: Habit, today: string): string[] {
  const stats = computeStats(habit, today);
  const best = stats.bestWeekday
    ? `${WEEKDAY_SHORT[stats.bestWeekday.weekday]} (${stats.bestWeekday.count})`
    : "-";
  return [
    `${habit.name} (${habit.id})`,
    `  schedule         ${formatSchedule(habit.schedule)}`,
    `  target           ${habit.target} per day`,
    `  created          ${localDateKey(new Date(habit.createdAt))}`,
    `  current streak   ${streakFlame(stats.current)}`,
    `  longest streak   ${plural(stats.longest, "day")}`,
    `  completion       ${
      stats.due === 0
        ? "n/a (no scheduled days yet)"
        : `${Math.round(stats.completionRate * 100)}% (${stats.completed}/${stats.due} scheduled days)`
    }`,
    `  best day         ${best}`,
    `  completed days   ${stats.totalCompletedDays}`,
  ];
}

interface HistoryItem {
  habit: Habit;
  count: number;
  target: number;
}

/** Month log, only days that have entries. */
export function renderHistory(habits: Habit[], month: string): string[] {
  const { start, end } = monthBounds(month);
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const lines = [`${MONTH_LONG[monthNumber - 1]} ${year} (${month})`];

  const byDate = new Map<string, HistoryItem[]>();
  for (const habit of habits) {
    for (const [date, entry] of Object.entries(habit.entries)) {
      if (date < start || date > end) continue;
      const items = byDate.get(date) ?? [];
      items.push({ habit, count: entry.count, target: entry.target });
      byDate.set(date, items);
    }
  }

  const dates = [...byDate.keys()].sort();
  if (dates.length === 0) {
    lines.push("", "Nothing recorded this month.");
    return lines;
  }

  lines.push("");
  let entries = 0;
  for (const date of dates) {
    lines.push(`${date} ${WEEKDAY_SHORT[weekdayOf(date)]}`);
    for (const item of byDate.get(date) ?? []) {
      const done = item.count >= item.target;
      entries += 1;
      lines.push(`  ${done ? "[x]" : "[~]"} ${padEnd(truncate(item.habit.name, 24), 24)} ${item.count}/${item.target}`);
    }
  }
  lines.push("", `${plural(dates.length, "day")} recorded, ${plural(entries, "entry", "entries")}.`);
  return lines;
}

export function renderExportJson(db: Database): string {
  return JSON.stringify(db, null, 2);
}

/** CSV, one row per recorded day, sorted by habit id then date. */
export function renderExportCsv(db: Database): string {
  const rows = ["habit_id,habit,schedule,date,count,target,completed"];
  const habits = [...db.habits].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  for (const habit of habits) {
    for (const date of Object.keys(habit.entries).sort()) {
      const entry = habit.entries[date];
      rows.push(
        [
          habit.id,
          csvField(habit.name),
          csvField(formatSchedule(habit.schedule)),
          date,
          String(entry.count),
          String(entry.target),
          entry.count >= entry.target ? "true" : "false",
        ].join(","),
      );
    }
  }
  return rows.join("\n");
}
