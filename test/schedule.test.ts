import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSchedule, isScheduled, parseSchedule } from "../src/schedule.ts";

test("parses daily", () => {
  assert.deepEqual(parseSchedule("daily"), { kind: "daily" });
  assert.deepEqual(parseSchedule("Everyday"), { kind: "daily" });
});

test("parses weekdays", () => {
  assert.deepEqual(parseSchedule("weekdays"), { kind: "weekdays" });
});

test("parses weekly with aliases, dedupe and sort", () => {
  assert.deepEqual(parseSchedule("weekly:Wed,mon,Monday"), { kind: "weekly", days: [1, 3] });
});

test("weekly without days is an error", () => {
  assert.throws(() => parseSchedule("weekly"), /needs days/);
  assert.throws(() => parseSchedule("weekly:"), /at least one day/);
});

test("unknown days are an error", () => {
  assert.throws(() => parseSchedule("weekly:funday"), /unknown day "funday"/);
});

test("unknown schedules are an error", () => {
  assert.throws(() => parseSchedule("hourly"), /unknown schedule "hourly"/);
});

test("formatSchedule round-trips canonical specs", () => {
  for (const spec of ["daily", "weekdays", "weekly:mon,wed"]) {
    assert.equal(formatSchedule(parseSchedule(spec)), spec);
  }
});

test("formatSchedule displays weekly Monday-first", () => {
  assert.equal(formatSchedule({ kind: "weekly", days: [0, 3] }), "weekly:wed,sun");
});

test("isScheduled: daily every day", () => {
  assert.equal(isScheduled({ kind: "daily" }, "2026-12-19"), true);
  assert.equal(isScheduled({ kind: "daily" }, "2026-12-20"), true);
});

test("isScheduled: weekdays skips the weekend", () => {
  assert.equal(isScheduled({ kind: "weekdays" }, "2026-12-18"), true); // Fri
  assert.equal(isScheduled({ kind: "weekdays" }, "2026-12-19"), false); // Sat
  assert.equal(isScheduled({ kind: "weekdays" }, "2026-12-20"), false); // Sun
  assert.equal(isScheduled({ kind: "weekdays" }, "2026-12-21"), true); // Mon
});

test("isScheduled: weekly only on chosen days", () => {
  const schedule = parseSchedule("weekly:mon,wed");
  assert.equal(isScheduled(schedule, "2026-12-21"), true); // Mon
  assert.equal(isScheduled(schedule, "2026-12-22"), false); // Tue
  assert.equal(isScheduled(schedule, "2026-12-23"), true); // Wed
});
