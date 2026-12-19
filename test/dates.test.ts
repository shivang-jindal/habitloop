import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  dateRange,
  daysBetween,
  formatLongDate,
  isValidDateKey,
  isValidMonth,
  localDateKey,
  monthBounds,
  parseDateKey,
  resolveDateInput,
  todayKey,
  weekdayOf,
} from "../src/dates.ts";
import { fixedClock } from "../src/clock.ts";

test("localDateKey formats with zero padding", () => {
  assert.equal(localDateKey(new Date(2026, 0, 5, 12)), "2026-01-05");
  assert.equal(localDateKey(new Date(2026, 11, 19, 0)), "2026-12-19");
});

test("todayKey follows the injected clock", () => {
  assert.equal(todayKey(fixedClock("2026-12-19T23:59:00")), "2026-12-19");
  assert.equal(todayKey(fixedClock("2027-01-01T00:01:00")), "2027-01-01");
});

test("addDays crosses month and year boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});

test("addDays is DST-safe (calendar days, not 24h slices)", () => {
  // 2026-03-08 is the US DST spring-forward date.
  assert.equal(addDays("2026-03-07", 1), "2026-03-08");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09");
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("addDays round-trips", () => {
  assert.equal(addDays(addDays("2026-06-15", 40), -40), "2026-06-15");
});

test("daysBetween is signed and exact", () => {
  assert.equal(daysBetween("2026-12-19", "2026-12-01"), -18);
  assert.equal(daysBetween("2026-12-01", "2026-12-19"), 18);
  assert.equal(daysBetween("2026-12-19", "2026-12-19"), 0);
});

test("weekdayOf returns stable weekdays", () => {
  assert.equal(weekdayOf("2026-12-19"), 6); // Saturday
  assert.equal(weekdayOf("2026-12-21"), 1); // Monday
});

test("isValidDateKey rejects impossible dates and garbage", () => {
  assert.equal(isValidDateKey("2026-12-19"), true);
  assert.equal(isValidDateKey("2028-02-29"), true);
  assert.equal(isValidDateKey("2026-02-29"), false);
  assert.equal(isValidDateKey("2026-02-30"), false);
  assert.equal(isValidDateKey("2026-13-01"), false);
  assert.equal(isValidDateKey("19-12-2026"), false);
  assert.equal(isValidDateKey(""), false);
});

test("monthBounds clamps to the real end of month", () => {
  assert.deepEqual(monthBounds("2026-12"), { start: "2026-12-01", end: "2026-12-31" });
  assert.deepEqual(monthBounds("2028-02"), { start: "2028-02-01", end: "2028-02-29" });
  assert.deepEqual(monthBounds("2026-04"), { start: "2026-04-01", end: "2026-04-30" });
});

test("month validation rejects bad months", () => {
  assert.equal(isValidMonth("2026-01"), true);
  assert.equal(isValidMonth("2026-13"), false);
  assert.equal(isValidMonth("2026-1"), false);
  assert.throws(() => monthBounds("nope"), /invalid month/);
});

test("resolveDateInput understands today, yesterday and dates", () => {
  assert.equal(resolveDateInput("today", "2026-12-19"), "2026-12-19");
  assert.equal(resolveDateInput("yesterday", "2026-12-19"), "2026-12-18");
  assert.equal(resolveDateInput("2026-01-02", "2026-12-19"), "2026-01-02");
  assert.throws(() => resolveDateInput("tomorrow", "2026-12-19"), /invalid date/);
});

test("parseDateKey rejects malformed keys", () => {
  assert.throws(() => parseDateKey("2026/12/19"), /invalid date/);
});

test("formatLongDate is locale-independent", () => {
  assert.equal(formatLongDate("2026-12-19"), "Sat Dec 19, 2026");
});

test("dateRange is inclusive", () => {
  assert.deepEqual(dateRange("2026-12-30", "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.deepEqual(dateRange("2026-12-19", "2026-12-19"), ["2026-12-19"]);
});
