import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Database, Entry, Habit, Schedule } from "./types.ts";
import { StoreError } from "./errors.ts";

export const SCHEMA_VERSION = 1;
export const DATA_FILE = "habits.json";
export const HOME_ENV = "HABITLOOP_HOME";

export function emptyDatabase(): Database {
  return { schemaVersion: SCHEMA_VERSION, nextId: 1, habits: [] };
}

/** Platform user data directory, overridable with HABITLOOP_HOME. */
export function defaultHome(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir(),
): string {
  if (platform === "win32") {
    const appData = env.APPDATA && env.APPDATA.trim() !== "" ? env.APPDATA : join(home, "AppData", "Roaming");
    return join(appData, "habitloop");
  }
  if (platform === "darwin") {
    return join(home, "Library", "Application Support", "habitloop");
  }
  const xdg = env.XDG_DATA_HOME;
  const dataRoot = xdg && xdg.trim() !== "" ? xdg : join(home, ".local", "share");
  return join(dataRoot, "habitloop");
}

export function resolveHome(env: Record<string, string | undefined> = process.env): string {
  const override = env[HOME_ENV];
  return override && override.trim() !== "" ? override : defaultHome(env);
}

export function dataFilePath(home: string): string {
  return join(home, DATA_FILE);
}

interface LoadedDatabase {
  db: Database;
  path: string;
  exists: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function versionOf(raw: unknown): number {
  if (isRecord(raw) && typeof raw.schemaVersion === "number") return raw.schemaVersion;
  return 0; // pre-versioned files are schema 0
}

/**
 * Version 0 was the pre-versioned format: either a bare array of habits or
 * { habits: [...] }. Version 1 wraps that in an envelope with schemaVersion
 * and nextId.
 */
function migrateV0toV1(raw: unknown): Database {
  const habits = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.habits) ? raw.habits : null;
  if (habits === null) {
    throw new StoreError(
      `cannot migrate the data file from schema version 0: expected an array of habits or { habits: [...] }`,
    );
  }
  let maxId = 0;
  for (const habit of habits) {
    if (!isRecord(habit) || typeof habit.id !== "string") continue;
    const match = /^h(\d+)$/.exec(habit.id);
    if (match) maxId = Math.max(maxId, Number(match[1]));
  }
  return { schemaVersion: 1, nextId: maxId + 1, habits: habits as Habit[] };
}

const MIGRATIONS: Record<number, (raw: unknown) => Database> = {
  0: migrateV0toV1,
};

function corrupt(path: string, detail: string): StoreError {
  return new StoreError(`${path} is corrupt: ${detail}. Refusing to touch it - fix or move the file, then retry.`);
}

function validateSchedule(value: unknown, where: string): Schedule {
  if (!isRecord(value) || typeof value.kind !== "string") {
    throw new StoreError(`${where}: schedule must be an object with a kind`);
  }
  if (value.kind === "daily") return { kind: "daily" };
  if (value.kind === "weekdays") return { kind: "weekdays" };
  if (value.kind === "weekly") {
    if (!Array.isArray(value.days) || value.days.length === 0) {
      throw new StoreError(`${where}: weekly schedule needs a non-empty days array`);
    }
    for (const day of value.days) {
      if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6) {
        throw new StoreError(`${where}: weekly schedule day ${String(day)} is not 0..6`);
      }
    }
    return { kind: "weekly", days: [...new Set(value.days as number[])].sort((a, b) => a - b) };
  }
  throw new StoreError(`${where}: unknown schedule kind "${value.kind}"`);
}

function validateEntries(value: unknown, where: string): Record<string, Entry> {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new StoreError(`${where}: entries must be an object`);
  const entries: Record<string, Entry> = {};
  for (const [date, entry] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new StoreError(`${where}: entry date "${date}" is not YYYY-MM-DD`);
    if (!isRecord(entry)) throw new StoreError(`${where}: entry ${date} must be an object`);
    const { count, target, at } = entry;
    if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
      throw new StoreError(`${where}: entry ${date} has an invalid count`);
    }
    if (typeof target !== "number" || !Number.isInteger(target) || target < 1) {
      throw new StoreError(`${where}: entry ${date} has an invalid target`);
    }
    entries[date] = { count, target, at: typeof at === "string" ? at : "" };
  }
  return entries;
}

function validateHabit(value: unknown, index: number, path: string): Habit {
  const where = `${path}: habits[${index}]`;
  if (!isRecord(value)) throw new StoreError(`${where} must be an object`);
  if (typeof value.id !== "string" || value.id === "") throw new StoreError(`${where}: missing id`);
  if (typeof value.name !== "string" || value.name.trim() === "") throw new StoreError(`${where}: missing name`);
  if (typeof value.target !== "number" || !Number.isInteger(value.target) || value.target < 1) {
    throw new StoreError(`${where}: target must be a positive integer`);
  }
  if (typeof value.createdAt !== "string" || Number.isNaN(new Date(value.createdAt).getTime())) {
    throw new StoreError(`${where}: createdAt must be an ISO timestamp`);
  }
  return {
    id: value.id,
    name: value.name,
    schedule: validateSchedule(value.schedule, where),
    target: value.target,
    createdAt: value.createdAt,
    entries: validateEntries(value.entries, where),
  };
}

function validateDatabase(raw: unknown, path: string): Database {
  if (!isRecord(raw)) throw corrupt(path, "top level is not an object");
  if (raw.schemaVersion !== SCHEMA_VERSION) throw corrupt(path, `unexpected schemaVersion ${String(raw.schemaVersion)}`);
  if (!Array.isArray(raw.habits)) throw corrupt(path, "habits is not an array");
  const habits = raw.habits.map((habit, index) => validateHabit(habit, index, path));
  const ids = new Set<string>();
  for (const habit of habits) {
    if (ids.has(habit.id)) throw corrupt(path, `duplicate habit id "${habit.id}"`);
    ids.add(habit.id);
  }
  const nextIdRaw = typeof raw.nextId === "number" && Number.isInteger(raw.nextId) && raw.nextId > 0 ? raw.nextId : 1;
  // A hand-edited or stale nextId must never hand out an id that already exists.
  let maxId = 0;
  for (const habit of habits) {
    const match = /^h(\d+)$/.exec(habit.id);
    if (match) maxId = Math.max(maxId, Number(match[1]));
  }
  const nextId = Math.max(nextIdRaw, maxId + 1);
  return { schemaVersion: SCHEMA_VERSION, nextId, habits };
}

/**
 * Parse and migrate file contents up to the current schema.
 * Unknown or newer versions are refused, never rewritten.
 */
export function parseDatabase(text: string, path = DATA_FILE): Database {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new StoreError(`${path} is not valid JSON (${(err as Error).message}). Refusing to touch it - fix or move the file, then retry.`);
  }
  const found = versionOf(raw);
  if (found > SCHEMA_VERSION) {
    throw new StoreError(
      `${path} has schema version ${found} but this build understands up to ${SCHEMA_VERSION}. Refusing to overwrite it - upgrade habitloop or move the file aside.`,
    );
  }
  let data: unknown = raw;
  let version = found;
  while (version < SCHEMA_VERSION) {
    const migration = MIGRATIONS[version];
    if (!migration) {
      throw new StoreError(
        `${path} has schema version ${version} and no migration to ${SCHEMA_VERSION} is known. Refusing to overwrite it - upgrade habitloop or move the file aside.`,
      );
    }
    data = migration(data);
    version = (data as Database).schemaVersion;
  }
  return validateDatabase(data, path);
}

/** Read the database. A missing file is an empty database; nothing is created on read. */
export function loadDatabase(home: string): LoadedDatabase {
  const path = dataFilePath(home);
  if (!existsSync(path)) return { db: emptyDatabase(), path, exists: false };
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    throw new StoreError(`cannot read ${path}: ${(err as Error).message}`);
  }
  return { db: parseDatabase(text, path), path, exists: true };
}

/** Refuse to clobber a file we cannot safely interpret (corrupt or newer schema). */
function assertSafeToWrite(path: string): void {
  if (!existsSync(path)) return;
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    throw new StoreError(`cannot read ${path} before writing: ${(err as Error).message}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new StoreError(`refusing to overwrite ${path}: it contains invalid JSON. Fix or move the file first.`);
  }
  const version = versionOf(raw);
  if (version > SCHEMA_VERSION) {
    throw new StoreError(
      `refusing to overwrite ${path}: schema version ${version} is newer than this build supports (${SCHEMA_VERSION}).`,
    );
  }
}

/** Atomic write: temp file in the same directory, fsync, rename over the target. */
export function saveDatabase(home: string, db: Database): string {
  const path = dataFilePath(home);
  mkdirSync(home, { recursive: true });
  assertSafeToWrite(path);
  const payload = `${JSON.stringify({ ...db, schemaVersion: SCHEMA_VERSION }, null, 2)}\n`;
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const fd = openSync(tmp, "w");
    try {
      writeFileSync(fd, payload, "utf8");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, path);
  } catch (err) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // best effort cleanup
    }
    if (err instanceof StoreError) throw err;
    throw new StoreError(`cannot write ${path}: ${(err as Error).message}`);
  }
  return path;
}
