import { test } from "node:test";
import assert from "node:assert/strict";
import { AmbiguousError, NotFoundError, UsageError } from "../src/errors.ts";
import { addHabit, editHabit, habitsDueOn, recordDone, recordUndo, removeHabit, resolveHabit } from "../src/habits.ts";
import { fixedClock } from "../src/clock.ts";
import { makeDatabase, makeHabit } from "./helpers.ts";

const NOW = fixedClock("2026-12-19T10:00:00").now();

test("addHabit assigns incrementing ids", () => {
  const db = makeDatabase();
  const first = addHabit(db, { name: "Read", schedule: { kind: "daily" }, target: 1, now: NOW });
  const second = addHabit(db, { name: "Water", schedule: { kind: "daily" }, target: 8, now: NOW });
  assert.equal(first.id, "h1");
  assert.equal(second.id, "h2");
  assert.equal(db.nextId, 3);
});

test("addHabit normalises whitespace in names", () => {
  const db = makeDatabase();
  const habit = addHabit(db, { name: "  Read   20   pages ", schedule: { kind: "daily" }, target: 1, now: NOW });
  assert.equal(habit.name, "Read 20 pages");
});

test("addHabit rejects empty names", () => {
  assert.throws(() => addHabit(makeDatabase(), { name: "   ", schedule: { kind: "daily" }, target: 1, now: NOW }), UsageError);
});

test("addHabit rejects names over the limit", () => {
  assert.throws(
    () => addHabit(makeDatabase(), { name: "x".repeat(81), schedule: { kind: "daily" }, target: 1, now: NOW }),
    /too long/,
  );
});

test("addHabit rejects duplicate names case-insensitively", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Read" })]);
  assert.throws(
    () => addHabit(db, { name: "read", schedule: { kind: "daily" }, target: 1, now: NOW }),
    /already exists \(h1\)/,
  );
});

test("addHabit rejects a non-positive or fractional target", () => {
  assert.throws(() => addHabit(makeDatabase(), { name: "A", schedule: { kind: "daily" }, target: 0, now: NOW }), /positive integer/);
  assert.throws(() => addHabit(makeDatabase(), { name: "B", schedule: { kind: "daily" }, target: 1.5, now: NOW }), /positive integer/);
});

test("addHabit never reuses an existing id even when nextId is stale", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "First" })]);
  db.nextId = 1;
  const added = addHabit(db, { name: "Second", schedule: { kind: "daily" }, target: 1, now: NOW });
  assert.equal(added.id, "h2");
  assert.equal(new Set(db.habits.map((habit) => habit.id)).size, 2);
});

test("editHabit renames, reschedules and retargets in place", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Read", target: 1 })]);
  const result = editHabit(db, "Read", { name: "Read books", schedule: { kind: "weekly", days: [1, 3] }, target: 20 });
  assert.deepEqual(result.changed, ["name", "schedule", "target"]);
  assert.equal(db.habits[0]?.name, "Read books");
  assert.deepEqual(db.habits[0]?.schedule, { kind: "weekly", days: [1, 3] });
  assert.equal(db.habits[0]?.target, 20);
  // The id and its entries are untouched.
  assert.equal(db.habits[0]?.id, "h1");
});

test("editHabit rejects a name that is already taken", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Read" }), makeHabit({ id: "h2", name: "Water" })]);
  assert.throws(() => editHabit(db, "h1", { name: "water" }), /already exists \(h2\)/);
});

test("editHabit rejects an empty name and a bad target", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Read" })]);
  assert.throws(() => editHabit(db, "h1", { name: "  " }), /cannot be empty/);
  assert.throws(() => editHabit(db, "h1", { target: 0 }), /positive integer/);
});

test("resolveHabit matches id, bare number, name and prefix", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Read 20 pages" }), makeHabit({ id: "h2", name: "Water" })]);
  assert.equal(resolveHabit(db, "h1").name, "Read 20 pages");
  assert.equal(resolveHabit(db, "1").name, "Read 20 pages");
  assert.equal(resolveHabit(db, "water").name, "Water");
  assert.equal(resolveHabit(db, "Wat").name, "Water");
});

test("resolveHabit reports missing habits", () => {
  assert.throws(() => resolveHabit(makeDatabase(), "nope"), NotFoundError);
});

test("resolveHabit reports ambiguous prefixes", () => {
  const db = makeDatabase([
    makeHabit({ id: "h1", name: "Read fiction" }),
    makeHabit({ id: "h2", name: "Read non-fiction" }),
  ]);
  assert.throws(() => resolveHabit(db, "Read"), AmbiguousError);
});

test("recordDone accumulates counts and completes at the target", () => {
  const db = makeDatabase([makeHabit({ id: "h1", name: "Water", target: 8 })]);
  const first = recordDone(db, "Water", { date: "2026-12-19", count: 3, now: NOW });
  assert.equal(first.entry.count, 3);
  assert.equal(first.completed, false);
  const second = recordDone(db, "Water", { date: "2026-12-19", count: 5, now: NOW });
  assert.equal(second.entry.count, 8);
  assert.equal(second.completed, true);
  assert.equal(second.previous, 3);
});

test("recordDone uses the current target on each update", () => {
  const db = makeDatabase([makeHabit({ id: "h1", target: 4 })]);
  recordDone(db, "h1", { date: "2026-12-19", count: 4, now: NOW });
  db.habits[0].target = 10;
  recordDone(db, "h1", { date: "2026-12-19", count: 1, now: NOW });
  assert.equal(db.habits[0].entries["2026-12-19"].target, 10);
});

test("recordDone refuses dates before the habit existed", () => {
  const db = makeDatabase([makeHabit({ createdAt: "2026-12-10T12:00:00" })]);
  assert.throws(() => recordDone(db, "h1", { date: "2026-12-09", count: 1, now: NOW }), /created on 2026-12-10/);
});

test("recordDone refuses non-positive counts and bad dates", () => {
  const db = makeDatabase([makeHabit()]);
  assert.throws(() => recordDone(db, "h1", { date: "2026-12-19", count: 0, now: NOW }), /positive integer/);
  assert.throws(() => recordDone(db, "h1", { date: "2026-02-30", count: 1, now: NOW }), /invalid date/);
});

test("recordUndo clears a day or subtracts units", () => {
  const db = makeDatabase([makeHabit({ id: "h1" })]);
  recordDone(db, "h1", { date: "2026-12-19", count: 3, now: NOW });
  const partial = recordUndo(db, "h1", { date: "2026-12-19", count: 1, now: NOW });
  assert.equal(partial.removed, false);
  assert.equal(partial.entry?.count, 2);
  const cleared = recordUndo(db, "h1", { date: "2026-12-19", now: NOW });
  assert.equal(cleared.removed, true);
  assert.equal(db.habits[0].entries["2026-12-19"], undefined);
});

test("recordUndo on an empty day reports no entry", () => {
  const db = makeDatabase([makeHabit()]);
  const result = recordUndo(db, "h1", { date: "2026-12-19", now: NOW });
  assert.equal(result.entry, undefined);
  assert.equal(result.removed, false);
});

test("removeHabit deletes it and leaves nextId monotonic", () => {
  const db = makeDatabase();
  addHabit(db, { name: "A", schedule: { kind: "daily" }, target: 1, now: NOW });
  addHabit(db, { name: "B", schedule: { kind: "daily" }, target: 1, now: NOW });
  removeHabit(db, "h1");
  assert.equal(db.habits.length, 1);
  const third = addHabit(db, { name: "C", schedule: { kind: "daily" }, target: 1, now: NOW });
  assert.equal(third.id, "h3");
});

test("habitsDueOn filters by schedule and creation date", () => {
  const db = makeDatabase([
    makeHabit({ id: "h1", name: "Weekday", schedule: { kind: "weekdays" }, createdAt: "2026-12-01T12:00:00" }),
    makeHabit({ id: "h2", name: "Weekend", schedule: { kind: "weekly", days: [6, 0] }, createdAt: "2026-12-01T12:00:00" }),
    makeHabit({ id: "h3", name: "Future", createdAt: "2026-12-25T12:00:00" }),
  ]);
  // 2026-12-19 is a Saturday.
  assert.deepEqual(habitsDueOn(db, "2026-12-19").map((habit) => habit.name), ["Weekend"]);
  assert.deepEqual(habitsDueOn(db, "2026-12-21").map((habit) => habit.name), ["Weekday"]);
});
