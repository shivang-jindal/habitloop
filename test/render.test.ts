import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renderExportCsv,
  renderExportJson,
  renderHabitStats,
  renderHistory,
  renderList,
  renderStatsTable,
  renderWeek,
} from "../src/render.ts";
import { makeDatabase, makeEntry, makeHabit } from "./helpers.ts";

test("renderList shows checkboxes, progress and a done count", () => {
  const habits = [
    makeHabit({ id: "h1", name: "Water", target: 4, entries: { "2026-12-19": makeEntry(2, 4) } }),
  ];
  const lines = renderList(habits, "2026-12-19");
  assert.ok(lines.some((line) => line.startsWith("[~] Water") && line.includes("[#####-----] 2/4")));
  assert.ok(lines.includes("0/1 done today"));
});

test("renderList marks unscheduled habits", () => {
  const weekly = makeHabit({ schedule: { kind: "weekly", days: [1] } }); // Monday
  const lines = renderList([weekly], "2026-12-19"); // Saturday
  assert.ok(lines.some((line) => line.includes("not scheduled today")));
  assert.ok(lines.includes("No habits scheduled today."));
});

test("renderList hints when empty", () => {
  const lines = renderList([], "2026-12-19");
  assert.ok(lines[0].startsWith("No habits yet"));
});

test("renderWeek draws a 7-column grid ending today", () => {
  const habit = makeHabit({ createdAt: "2026-12-18T12:00:00", entries: { "2026-12-19": makeEntry(1) } });
  const lines = renderWeek([habit], "2026-12-19");
  assert.ok(lines[0].includes("2026-12-13 .. 2026-12-19"));
  assert.ok(lines.some((line) => line.includes("19*")));
  const row = lines.find((line) => line.startsWith("Read"));
  assert.ok(row);
  assert.ok(row.includes("[.]"));
  assert.ok(row.trimEnd().endsWith("[x]"));
});

test("renderStatsTable has a row per habit", () => {
  const lines = renderStatsTable([makeHabit({ id: "h1" }), makeHabit({ id: "h2", name: "Water" })], "2026-12-19");
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes("Streak"));
  assert.ok(lines[1].startsWith("Read"));
  assert.ok(lines[2].startsWith("Water"));
});

test("renderHabitStats shows n/a rate when nothing was due", () => {
  const habit = makeHabit({ schedule: { kind: "weekdays" }, createdAt: "2026-12-19T09:00:00" }); // Saturday
  const lines = renderHabitStats(habit, "2026-12-19");
  assert.ok(lines.some((line) => line.includes("n/a (no scheduled days yet)")));
});

test("renderHistory only lists entries in the month", () => {
  const habit = makeHabit({
    entries: {
      "2026-11-30": makeEntry(1),
      "2026-12-01": makeEntry(1),
      "2026-12-15": makeEntry(2, 4),
    },
  });
  const lines = renderHistory([habit], "2026-12");
  assert.ok(lines.includes("2026-12-01 Tue"));
  assert.ok(!lines.some((line) => line.includes("2026-11-30")));
  assert.ok(lines.some((line) => line.includes("[~] Read") && line.includes("2/4")));
  assert.ok(lines.some((line) => line.includes("2 days recorded, 2 entries.")));
});

test("renderHistory reports an empty month", () => {
  const lines = renderHistory([makeHabit()], "2026-11");
  assert.ok(lines.includes("Nothing recorded this month."));
});

test("renderExportCsv quotes names and sorts dates", () => {
  const db = makeDatabase([
    makeHabit({
      id: "h2",
      name: "Read, daily",
      entries: { "2026-12-19": makeEntry(1), "2026-12-01": makeEntry(1) },
    }),
  ]);
  const lines = renderExportCsv(db).split("\n");
  assert.equal(lines[0], "habit_id,habit,schedule,date,count,target,completed");
  assert.ok(lines[1].startsWith('h2,"Read, daily",daily,2026-12-01'));
  assert.ok(lines[2].startsWith('h2,"Read, daily",daily,2026-12-19'));
});

test("renderExportJson round-trips through JSON.parse", () => {
  const db = makeDatabase([makeHabit()]);
  assert.deepEqual(JSON.parse(renderExportJson(db)), db);
});
