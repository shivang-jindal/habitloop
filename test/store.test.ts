import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { StoreError } from "../src/errors.ts";
import {
  SCHEMA_VERSION,
  dataFilePath,
  defaultHome,
  emptyDatabase,
  loadDatabase,
  resolveHome,
  saveDatabase,
} from "../src/store.ts";
import { makeDatabase, makeHabit, tempHome } from "./helpers.ts";

function withHome(fn: (home: string, path: string) => void): void {
  const { home, cleanup } = tempHome();
  try {
    fn(home, dataFilePath(home));
  } finally {
    cleanup();
  }
}

test("missing file loads as an empty database and creates nothing", () => {
  withHome((home, path) => {
    const loaded = loadDatabase(home);
    assert.deepEqual(loaded.db, emptyDatabase());
    assert.equal(loaded.exists, false);
    assert.equal(existsSync(path), false);
  });
});

test("save then load round-trips", () => {
  withHome((home) => {
    const db = makeDatabase([makeHabit({ entries: { "2026-12-19": { count: 2, target: 4, at: "2026-12-19T10:00:00.000Z" } } })]);
    saveDatabase(home, db);
    const loaded = loadDatabase(home);
    assert.deepEqual(loaded.db.habits, db.habits);
    assert.equal(loaded.db.schemaVersion, SCHEMA_VERSION);
    assert.equal(loaded.exists, true);
  });
});

test("writes are atomic: no temp files remain", () => {
  withHome((home) => {
    saveDatabase(home, emptyDatabase());
    saveDatabase(home, makeDatabase([makeHabit()]));
    const files = readdirSync(home);
    assert.deepEqual(files, ["habits.json"]);
  });
});

test("saved file is pretty JSON with a schema version and trailing newline", () => {
  withHome((home, path) => {
    saveDatabase(home, emptyDatabase());
    const text = readFileSync(path, "utf8");
    const raw = JSON.parse(text);
    assert.equal(raw.schemaVersion, SCHEMA_VERSION);
    assert.ok(text.endsWith("\n"));
    assert.ok(text.includes("\n  \"habits\""));
  });
});

test("corrupt JSON is reported with the path and left untouched", () => {
  withHome((home, path) => {
    writeFileSync(path, "{ not json", "utf8");
    assert.throws(
      () => loadDatabase(home),
      (err: unknown) => err instanceof StoreError && err.message.includes(path),
    );
    assert.equal(readFileSync(path, "utf8"), "{ not json");
  });
});

test("a newer schema version is refused on load and on save", () => {
  withHome((home, path) => {
    const text = JSON.stringify({ schemaVersion: 99, nextId: 1, habits: [] });
    writeFileSync(path, text, "utf8");
    assert.throws(() => loadDatabase(home), /schema version 99/);
    assert.throws(() => saveDatabase(home, emptyDatabase()), /schema version 99/);
    assert.equal(readFileSync(path, "utf8"), text);
  });
});

test("an unknown intermediate schema version is refused", () => {
  withHome((home, path) => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 0.5, habits: [] }), "utf8");
    assert.throws(() => loadDatabase(home), /no migration/);
  });
});

test("legacy unversioned array migrates to v1 on load", () => {
  withHome((home, path) => {
    writeFileSync(path, JSON.stringify([makeHabit({ id: "h3" })]), "utf8");
    const loaded = loadDatabase(home);
    assert.equal(loaded.db.schemaVersion, 1);
    assert.equal(loaded.db.habits.length, 1);
    assert.equal(loaded.db.nextId, 4);
  });
});

test("legacy { habits } envelope migrates to v1", () => {
  withHome((home, path) => {
    writeFileSync(path, JSON.stringify({ habits: [makeHabit({ id: "h1" }), makeHabit({ id: "h2", name: "Water" })] }), "utf8");
    const loaded = loadDatabase(home);
    assert.equal(loaded.db.habits.length, 2);
    assert.equal(loaded.db.nextId, 3);
  });
});

test("an unrecognised legacy shape is refused and kept on disk", () => {
  withHome((home, path) => {
    const text = JSON.stringify({ nope: true });
    writeFileSync(path, text, "utf8");
    assert.throws(() => loadDatabase(home), /cannot migrate/);
    assert.equal(readFileSync(path, "utf8"), text);
  });
});

test("structurally invalid habits are rejected with a location", () => {
  withHome((home, path) => {
    writeFileSync(
      path,
      JSON.stringify({
        schemaVersion: 1,
        nextId: 1,
        habits: [{ id: "h1", name: "x", schedule: { kind: "daily" }, target: 0, createdAt: "2026-12-01T12:00:00" }],
      }),
      "utf8",
    );
    assert.throws(() => loadDatabase(home), /habits\[0\].*target must be a positive integer/);
  });
});

test("duplicate habit ids are rejected", () => {
  withHome((home, path) => {
    writeFileSync(path, JSON.stringify(makeDatabase([makeHabit(), makeHabit()])), "utf8");
    assert.throws(() => loadDatabase(home), /duplicate habit id "h1"/);
  });
});

test("a stale nextId is raised past the existing ids on load", () => {
  withHome((home, path) => {
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, nextId: 1, habits: [makeHabit({ id: "h5" })] }), "utf8");
    assert.equal(loadDatabase(home).db.nextId, 6);
  });
});

test("defaultHome follows the platform", () => {
  assert.equal(
    defaultHome({ APPDATA: "C:\\Users\\me\\AppData\\Roaming" }, "win32", "C:\\Users\\me"),
    join("C:\\Users\\me\\AppData\\Roaming", "habitloop"),
  );
  assert.equal(
    defaultHome({}, "darwin", "/Users/me"),
    join("/Users/me", "Library", "Application Support", "habitloop"),
  );
  assert.equal(defaultHome({ XDG_DATA_HOME: "/xdg" }, "linux", "/home/me"), join("/xdg", "habitloop"));
  assert.equal(defaultHome({}, "linux", "/home/me"), join("/home/me", ".local", "share", "habitloop"));
});

test("resolveHome prefers HABITLOOP_HOME", () => {
  assert.equal(resolveHome({ HABITLOOP_HOME: "/data/x" }), "/data/x");
  assert.notEqual(resolveHome({}), "");
});
