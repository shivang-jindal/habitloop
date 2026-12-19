import type { Database, Entry, Habit, Schedule } from "./types.ts";
import { AmbiguousError, NotFoundError, UsageError } from "./errors.ts";
import { isValidDateKey, localDateKey } from "./dates.ts";
import { formatSchedule, isScheduled } from "./schedule.ts";

export const MAX_NAME_LENGTH = 80;

function createId(db: Database): string {
  const taken = new Set(db.habits.map((habit) => habit.id));
  let id = `h${db.nextId}`;
  while (taken.has(id)) {
    db.nextId += 1;
    id = `h${db.nextId}`;
  }
  db.nextId += 1;
  return id;
}

/** Trim, collapse inner whitespace and enforce the name rules. */
function normalizeName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name === "") throw new UsageError("habit name cannot be empty");
  if (name.length > MAX_NAME_LENGTH) {
    throw new UsageError(`habit name is too long (${name.length} > ${MAX_NAME_LENGTH} characters)`);
  }
  return name;
}

export interface AddHabitOptions {
  name: string;
  schedule: Schedule;
  target: number;
  now: Date;
}

/** Create a habit. Names are unique (case-insensitive) so references stay unambiguous. */
export function addHabit(db: Database, options: AddHabitOptions): Habit {
  const name = normalizeName(options.name);
  if (!Number.isInteger(options.target) || options.target < 1) {
    throw new UsageError("target must be a positive integer");
  }
  const clash = db.habits.find((habit) => habit.name.toLowerCase() === name.toLowerCase());
  if (clash) {
    throw new UsageError(`a habit named "${clash.name}" already exists (${clash.id})`);
  }
  const habit: Habit = {
    id: createId(db),
    name,
    schedule: options.schedule,
    target: options.target,
    createdAt: options.now.toISOString(),
    entries: {},
  };
  db.habits.push(habit);
  return habit;
}

/**
 * Find a habit by id ("h1" or "1"), exact name (case-insensitive) or a unique
 * name prefix. Throws NotFoundError or AmbiguousError otherwise.
 */
export function resolveHabit(db: Database, ref: string): Habit {
  const needle = ref.trim().toLowerCase();
  if (needle === "") throw new UsageError("habit reference cannot be empty");

  const byId = db.habits.find((habit) => habit.id.toLowerCase() === needle)
    ?? db.habits.find((habit) => habit.id.toLowerCase() === `h${needle}`);
  if (byId) return byId;

  const byName = db.habits.filter((habit) => habit.name.toLowerCase() === needle);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new AmbiguousError(
      `"${ref}" matches ${byName.length} habits: ${byName.map((h) => `${h.id} (${h.name})`).join(", ")}`,
      byName,
    );
  }

  const byPrefix = db.habits.filter((habit) => habit.name.toLowerCase().startsWith(needle));
  if (byPrefix.length === 1) return byPrefix[0];
  if (byPrefix.length > 1) {
    throw new AmbiguousError(
      `"${ref}" matches ${byPrefix.length} habits: ${byPrefix.map((h) => `${h.id} (${h.name})`).join(", ")}`,
      byPrefix,
    );
  }

  throw new NotFoundError(`no habit matches "${ref}" (try \`habitloop list\`)`);
}

export interface RecordDoneOptions {
  date: string;
  count: number;
  now: Date;
}

export interface DoneResult {
  habit: Habit;
  entry: Entry;
  completed: boolean;
  previous: number;
}

/** Add `count` units to a day. Completion needs count >= target. */
export function recordDone(db: Database, ref: string, options: RecordDoneOptions): DoneResult {
  const habit = resolveHabit(db, ref);
  if (!isValidDateKey(options.date)) throw new UsageError(`invalid date "${options.date}" (expected YYYY-MM-DD)`);
  if (!Number.isInteger(options.count) || options.count < 1) {
    throw new UsageError("count must be a positive integer");
  }
  const createdOn = localDateKey(new Date(habit.createdAt));
  if (options.date < createdOn) {
    throw new UsageError(`cannot record ${options.date}: "${habit.name}" was created on ${createdOn}`);
  }
  const existing = habit.entries[options.date];
  const previous = existing?.count ?? 0;
  const target = habit.target;
  const entry: Entry = { count: previous + options.count, target, at: options.now.toISOString() };
  habit.entries[options.date] = entry;
  return { habit, entry, completed: entry.count >= entry.target, previous };
}

export interface RecordUndoOptions {
  date: string;
  count?: number;
  now: Date;
}

export interface UndoResult {
  habit: Habit;
  removed: boolean;
  entry?: Entry;
}

/** Clear a day, or subtract `count` units when given. */
export function recordUndo(db: Database, ref: string, options: RecordUndoOptions): UndoResult {
  const habit = resolveHabit(db, ref);
  if (!isValidDateKey(options.date)) throw new UsageError(`invalid date "${options.date}" (expected YYYY-MM-DD)`);
  if (options.count !== undefined && (!Number.isInteger(options.count) || options.count < 1)) {
    throw new UsageError("count must be a positive integer");
  }
  const entry = habit.entries[options.date];
  if (entry === undefined) return { habit, removed: false };
  if (options.count === undefined || options.count >= entry.count) {
    delete habit.entries[options.date];
    return { habit, removed: true, entry };
  }
  entry.count -= options.count;
  entry.at = options.now.toISOString();
  return { habit, removed: false, entry };
}

export function removeHabit(db: Database, ref: string): Habit {
  const habit = resolveHabit(db, ref);
  db.habits = db.habits.filter((candidate) => candidate.id !== habit.id);
  return habit;
}

export interface EditHabitOptions {
  name?: string;
  schedule?: Schedule;
  target?: number;
}

export interface EditHabitResult {
  habit: Habit;
  /** Which fields actually changed: name, schedule, target. */
  changed: string[];
}

/**
 * Change a habit's name, schedule or target in place. The id and every
 * recorded day stay as they are - entries keep the target they were recorded
 * against, so history is never rewritten.
 */
export function editHabit(db: Database, ref: string, changes: EditHabitOptions): EditHabitResult {
  const habit = resolveHabit(db, ref);
  const changed: string[] = [];

  if (changes.name !== undefined) {
    const name = normalizeName(changes.name);
    const clash = db.habits.find(
      (candidate) => candidate.id !== habit.id && candidate.name.toLowerCase() === name.toLowerCase(),
    );
    if (clash) throw new UsageError(`a habit named "${clash.name}" already exists (${clash.id})`);
    if (name !== habit.name) {
      habit.name = name;
      changed.push("name");
    }
  }

  if (changes.schedule !== undefined) {
    if (formatSchedule(changes.schedule) !== formatSchedule(habit.schedule)) {
      habit.schedule = changes.schedule;
      changed.push("schedule");
    }
  }

  if (changes.target !== undefined) {
    if (!Number.isInteger(changes.target) || changes.target < 1) {
      throw new UsageError("target must be a positive integer");
    }
    if (changes.target !== habit.target) {
      habit.target = changes.target;
      changed.push("target");
    }
  }

  return { habit, changed };
}

/** Habits due on a date, in id order. */
export function habitsDueOn(db: Database, date: string): Habit[] {
  return db.habits.filter((habit) => {
    const createdOn = localDateKey(new Date(habit.createdAt));
    if (date < createdOn) return false;
    return isScheduled(habit.schedule, date);
  });
}
