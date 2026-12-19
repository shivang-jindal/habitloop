import { test } from "node:test";
import assert from "node:assert/strict";
import type { Entry, Habit } from "../src/types.ts";
import { computeStats, currentStreak, isCompletedOn, longestStreak } from "../src/streaks.ts";
import { makeEntry, makeHabit } from "./helpers.ts";

function habitWith(entries: Record<string, Entry>, overrides: Partial<Habit> = {}): Habit {
  return makeHabit({ createdAt: "2026-12-01T12:00:00", entries, ...overrides });
}

test("no entries: zero streak and zero rate", () => {
  const stats = computeStats(habitWith({}), "2026-12-19");
  assert.equal(stats.current, 0);
  assert.equal(stats.longest, 0);
  assert.equal(stats.due, 19);
  assert.equal(stats.completionRate, 0);
  assert.equal(stats.bestWeekday, null);
});

test("consecutive completed days build a streak", () => {
  const habit = habitWith({
    "2026-12-17": makeEntry(1),
    "2026-12-18": makeEntry(1),
    "2026-12-19": makeEntry(1),
  });
  assert.equal(currentStreak(habit, "2026-12-19"), 3);
  assert.equal(longestStreak(habit, "2026-12-19"), 3);
});

test("a missed scheduled day breaks the current streak", () => {
  const habit = habitWith({
    "2026-12-16": makeEntry(1),
    "2026-12-17": makeEntry(1),
    "2026-12-19": makeEntry(1), // 18th missed
  });
  assert.equal(currentStreak(habit, "2026-12-19"), 1);
  assert.equal(longestStreak(habit, "2026-12-19"), 2);
});

test("an unfinished today does not break the streak yet", () => {
  const habit = habitWith({ "2026-12-17": makeEntry(1), "2026-12-18": makeEntry(1) });
  assert.equal(currentStreak(habit, "2026-12-19"), 2);
});

test("unscheduled days are skipped, not counted as misses", () => {
  // Mon/Wed/Fri habit: Wed 16 and Fri 18 done, weekend skipped, Mon 21 done.
  const habit = habitWith(
    { "2026-12-16": makeEntry(1), "2026-12-18": makeEntry(1), "2026-12-21": makeEntry(1) },
    { schedule: { kind: "weekly", days: [1, 3, 5] }, createdAt: "2026-12-14T12:00:00" },
  );
  assert.equal(currentStreak(habit, "2026-12-21"), 3);
});

test("weekday habit ignores the weekend between Friday and Monday", () => {
  const habit = habitWith(
    { "2026-12-18": makeEntry(1), "2026-12-21": makeEntry(1) },
    { schedule: { kind: "weekdays" } },
  );
  assert.equal(currentStreak(habit, "2026-12-21"), 2);
});

test("partial counts below target do not complete a day", () => {
  const habit = habitWith({ "2026-12-18": makeEntry(2, 4), "2026-12-19": makeEntry(4, 4) });
  assert.equal(isCompletedOn(habit, "2026-12-18"), false);
  assert.equal(isCompletedOn(habit, "2026-12-19"), true);
  assert.equal(currentStreak(habit, "2026-12-19"), 1);
});

test("days before the habit existed never count", () => {
  const habit = habitWith(
    { "2026-11-29": makeEntry(1), "2026-12-01": makeEntry(1) },
    { createdAt: "2026-12-01T12:00:00" },
  );
  assert.equal(longestStreak(habit, "2026-12-19"), 1);
  assert.equal(computeStats(habit, "2026-12-19").due, 19);
});

test("completion rate counts scheduled days through today", () => {
  const habit = habitWith(
    { "2026-12-18": makeEntry(1), "2026-12-19": makeEntry(1) }, // Sat 19 is not scheduled
    { schedule: { kind: "weekdays" } },
  );
  // Dec 1..19 2026 has 14 weekdays.
  const stats = computeStats(habit, "2026-12-19");
  assert.equal(stats.due, 14);
  assert.equal(stats.completed, 1);
  assert.equal(stats.completionRate, 1 / 14);
});

test("best weekday picks the day with most completions", () => {
  const habit = habitWith({
    "2026-12-07": makeEntry(1), // Mon
    "2026-12-14": makeEntry(1), // Mon
    "2026-12-15": makeEntry(1), // Tue
  });
  assert.deepEqual(computeStats(habit, "2026-12-31").bestWeekday, { weekday: 1, count: 2 });
});

test("entries after today do not count toward the current streak", () => {
  const habit = habitWith({ "2026-12-19": makeEntry(1), "2026-12-25": makeEntry(1) });
  assert.equal(currentStreak(habit, "2026-12-19"), 1);
  assert.equal(computeStats(habit, "2026-12-19").totalCompletedDays, 2);
});

test("a clock behind the creation date yields empty stats", () => {
  const habit = makeHabit({ createdAt: "2026-12-25T09:00:00" });
  const stats = computeStats(habit, "2026-12-19");
  assert.equal(stats.due, 0);
  assert.equal(stats.current, 0);
  assert.equal(stats.longest, 0);
});
