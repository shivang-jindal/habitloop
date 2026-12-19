import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCli, tempHome } from "./helpers.ts";

function withHome(fn: (home: string) => void): void {
  const { home, cleanup } = tempHome();
  try {
    fn(home);
  } finally {
    cleanup();
  }
}

test("--help prints usage and exits 0", () =>
  withHome((home) => {
    const result = runCli(["--help"], { home });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Usage:/);
    assert.match(result.stdout, /habitloop <command> \[options\]/);
  }));

test("--version prints the version", () =>
  withHome((home) => {
    const result = runCli(["--version"], { home });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /^habitloop \d+\.\d+\.\d+/);
  }));

test("unknown commands exit 2", () =>
  withHome((home) => {
    const result = runCli(["frobnicate"], { home });
    assert.equal(result.code, 2);
    assert.match(result.stderr, /unknown command "frobnicate"/);
  }));

test("unknown options exit 2", () =>
  withHome((home) => {
    const result = runCli(["list", "--wat"], { home });
    assert.equal(result.code, 2);
    assert.match(result.stderr, /unknown option "--wat"/);
  }));

test("add then list shows the habit with an empty checkbox", () =>
  withHome((home) => {
    const add = runCli(["add", "Read 20 pages"], { home });
    assert.equal(add.code, 0);
    assert.match(add.stdout, /Added h1: Read 20 pages \(daily, target 1\)/);
    const list = runCli(["list"], { home });
    assert.match(list.stdout, /\[ \] Read 20 pages/);
  }));

test("add rejects duplicate names with exit 2", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    const result = runCli(["add", "read"], { home });
    assert.equal(result.code, 2);
    assert.match(result.stderr, /already exists/);
  }));

test("edit changes name, schedule and target without touching the id", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    runCli(["done", "Read"], { home });
    const result = runCli(["edit", "Read", "--name", "Read books", "--schedule", "weekly:mon,wed", "--target", "20"], { home });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Updated h1: Read books \(weekly:mon,wed, target 20\) - changed name, schedule, target/);
    const stats = runCli(["stats", "Read books"], { home });
    assert.match(stats.stdout, /Read books \(h1\)/);
    assert.match(stats.stdout, /schedule {9}weekly:mon,wed/);
  }));

test("done accumulates --count and completes at the target", () =>
  withHome((home) => {
    runCli(["add", "Water", "--target", "3"], { home });
    const partial = runCli(["done", "Water", "--count", "2"], { home });
    assert.match(partial.stdout, /\[~\] Water - 2026-12-19 2\/3/);
    const complete = runCli(["done", "Water"], { home });
    assert.match(complete.stdout, /\[x\] Water - 2026-12-19 complete \(3\/3\)/);
    const list = runCli(["list"], { home });
    assert.match(list.stdout, /\[x\] Water/);
  }));

test("done --at backfills and undo clears", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home, now: "2026-12-16T10:00:00" });
    const done = runCli(["done", "Read", "--at", "2026-12-18"], { home });
    assert.equal(done.code, 0);
    const undo = runCli(["undo", "Read", "--at", "2026-12-18"], { home });
    assert.match(undo.stdout, /Removed Read entry for 2026-12-18/);
    const again = runCli(["undo", "Read", "--at", "2026-12-18"], { home });
    assert.equal(again.code, 1);
    assert.match(again.stderr, /nothing recorded on 2026-12-18|nothing to undo/);
  }));

test("done rejects future dates", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    const result = runCli(["done", "Read", "--at", "2026-12-25"], { home });
    assert.equal(result.code, 2);
    assert.match(result.stderr, /future date/);
  }));

test("week renders a grid", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    const result = runCli(["week"], { home });
    assert.match(result.stdout, /Last 7 days \(2026-12-13 \.\. 2026-12-19\)/);
    assert.match(result.stdout, /Habit/);
  }));

test("stats shows the streak built across days with the injected clock", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home, now: "2026-12-16T10:00:00" });
    runCli(["done", "Read"], { home, now: "2026-12-16T10:00:00" });
    runCli(["done", "Read"], { home, now: "2026-12-17T10:00:00" });
    runCli(["done", "Read"], { home, now: "2026-12-18T10:00:00" });
    runCli(["done", "Read"], { home, now: "2026-12-19T10:00:00" });
    const stats = runCli(["stats", "Read"], { home });
    assert.match(stats.stdout, /current streak {3}\^\^ 4d/);
    assert.match(stats.stdout, /longest streak {3}4 days/);
  }));

test("history shows the month log", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    runCli(["done", "Read"], { home });
    const result = runCli(["history", "--month", "2026-12"], { home });
    assert.match(result.stdout, /December 2026 \(2026-12\)/);
    assert.match(result.stdout, /2026-12-19 Sat/);
    assert.match(result.stdout, /1 day recorded, 1 entry\./);
  }));

test("rm previews by default and deletes with --yes", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    const preview = runCli(["rm", "Read"], { home });
    assert.match(preview.stdout, /Would remove h1: Read/);
    assert.match(runCli(["list"], { home }).stdout, /Read/);
    const removed = runCli(["rm", "Read", "--yes"], { home });
    assert.match(removed.stdout, /Removed h1: Read/);
    assert.match(runCli(["list"], { home }).stdout, /No habits yet/);
  }));

test("export --json prints the database", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    const result = runCli(["export", "--json"], { home });
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.habits[0].name, "Read");
  }));

test("export --csv prints rows", () =>
  withHome((home) => {
    runCli(["add", "Read"], { home });
    runCli(["done", "Read"], { home });
    const result = runCli(["export", "--csv"], { home });
    const lines = result.stdout.trimEnd().split("\n");
    assert.equal(lines[0], "habit_id,habit,schedule,date,count,target,completed");
    assert.match(lines[1], /^h1,Read,daily,2026-12-19,1,1,true$/);
  }));

test("a corrupt data file is reported and never overwritten", () =>
  withHome((home) => {
    const path = join(home, "habits.json");
    writeFileSync(path, "{ broken", "utf8");
    const list = runCli(["list"], { home });
    assert.equal(list.code, 1);
    assert.match(list.stderr, /not valid JSON/);
    assert.equal(readFileSync(path, "utf8"), "{ broken");
  }));

test("HABITLOOP_NOW overrides the clock and invalid values exit 2", () =>
  withHome((home) => {
    const ok = runCli(["list"], { home, now: "2026-01-02T10:00:00" });
    assert.equal(ok.code, 0);
    const bad = runCli(["list"], { home, env: { HABITLOOP_NOW: "not-a-date" } });
    assert.equal(bad.code, 2);
    assert.match(bad.stderr, /invalid clock time/);
  }));
