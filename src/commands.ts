import { flagBoolean, flagNumber, flagString, parseArgs } from "./args.ts";
import { clockFromEnv, type Clock } from "./clock.ts";
import { completionScript } from "./completions.ts";
import { isValidMonth, localDateKey, monthOf, resolveDateInput, todayKey } from "./dates.ts";
import { addHabit, editHabit, recordDone, recordUndo, removeHabit, resolveHabit } from "./habits.ts";
import { formatSchedule, isScheduled, parseSchedule } from "./schedule.ts";
import { loadDatabase, resolveHome, saveDatabase } from "./store.ts";
import {
  renderExportCsv,
  renderExportJson,
  renderHabitStats,
  renderHistory,
  renderList,
  renderStatsTable,
  renderWeek,
} from "./render.ts";
import { AmbiguousError, NotFoundError, StoreError, UsageError } from "./errors.ts";
import type { Database, Habit } from "./types.ts";

export interface CliIO {
  out(text: string): void;
  err(text: string): void;
  env: Record<string, string | undefined>;
}

export function processIO(): CliIO {
  return {
    out: (text) => process.stdout.write(`${text}\n`),
    err: (text) => process.stderr.write(`${text}\n`),
    env: process.env,
  };
}

const VERSION = "0.1.0";

const USAGE = `habitloop - a local-first habit tracker for your terminal

Usage:
  habitloop <command> [options]

Commands:
  add <name>         Create a habit
    --schedule <s>     daily | weekdays | weekly:mon,wed   (default: daily)
    --target <n>       units needed per day to count as done (default: 1)

  edit <id|name>     Change a habit (id and recorded days stay)
    --name <name>      new name
    --schedule <s>     new schedule
    --target <n>       new daily target

  done [id|name]     Mark a habit done for a day
    --at <date>        YYYY-MM-DD, "today" or "yesterday" (default: today)
    --count <n>        units to add toward the target (default: 1)

  undo [id|name]     Undo a completion
    --at <date>        date to undo (default: today)
    --count <n>        subtract n units instead of clearing the day

  list               Today's habits with checkboxes, progress and streaks
  week               Grid of the last 7 days
  stats [id|name]    Streaks, completion rate and best weekday
  history            Month log
    --month <YYYY-MM>  month to show (default: current month)

  rm <id|name>       Remove a habit
    --yes              actually delete (without it, rm only previews)

  export             Dump all data
    --json             JSON (default)
    --csv              CSV, one row per recorded day

  completions <bash|zsh|fish|powershell>
                     Print a shell completion script

  -h, --help         Show this help
  -v, --version      Show the version

Habits are addressed by id (h1 or 1) or by name (or a unique name prefix).

Environment:
  HABITLOOP_HOME    Data directory (default: OS user data dir)
  HABITLOOP_NOW     Override "now" with an ISO timestamp (tests, demos)

Exit codes: 0 ok, 1 nothing found / store problem, 2 bad usage.

Examples:
  habitloop add "Read 20 pages" --schedule weekdays
  habitloop add Water --target 8
  habitloop done Water --count 3
  habitloop week`;

interface CommandContext {
  io: CliIO;
  clock: Clock;
  today: string;
  home: string;
}

export function main(argv: string[], io: CliIO = processIO()): number {
  try {
    return run(argv, io);
  } catch (err) {
    if (err instanceof UsageError) {
      io.err(`error: ${err.message}`);
      io.err("Run `habitloop --help` for usage.");
      return 2;
    }
    if (err instanceof StoreError || err instanceof NotFoundError || err instanceof AmbiguousError) {
      io.err(`error: ${err.message}`);
      return 1;
    }
    throw err;
  }
}

function run(argv: string[], io: CliIO): number {
  const clock = usage(() => clockFromEnv(io.env));
  const today = todayKey(clock);
  const home = resolveHome(io.env);
  const [command, ...rest] = argv;

  if (command === undefined || command === "help") {
    io.out(USAGE);
    return 0;
  }
  if (command === "--help" || command === "-h") {
    io.out(USAGE);
    return 0;
  }
  if (command === "--version" || command === "-v" || command === "version") {
    io.out(`habitloop ${VERSION}`);
    return 0;
  }
  if (rest.includes("--help") || rest.includes("-h")) {
    io.out(USAGE);
    return 0;
  }

  const ctx: CommandContext = { io, clock, today, home };
  switch (command) {
    case "add":
      return cmdAdd(rest, ctx);
    case "edit":
      return cmdEdit(rest, ctx);
    case "done":
      return cmdDone(rest, ctx);
    case "undo":
      return cmdUndo(rest, ctx);
    case "list":
      return cmdList(rest, ctx);
    case "week":
      return cmdWeek(rest, ctx);
    case "stats":
      return cmdStats(rest, ctx);
    case "history":
      return cmdHistory(rest, ctx);
    case "rm":
      return cmdRm(rest, ctx);
    case "export":
      return cmdExport(rest, ctx);
    case "completions": {
      const parsed = parseArgs(rest);
      const [shell, extra] = parsed.positional;
      if (shell === undefined) throw new UsageError("usage: habitloop completions <bash|zsh|fish|powershell>");
      if (extra !== undefined) throw new UsageError(`unexpected argument "${extra}"`);
      ctx.io.out(completionScript(shell).trimEnd());
      return 0;
    }
    default:
      throw new UsageError(`unknown command "${command}"`);
  }
}

/** Turn plain Error messages from input parsers into usage errors. */
function usage<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof UsageError) throw err;
    throw new UsageError((err as Error).message);
  }
}

function load(home: string): Database {
  return loadDatabase(home).db;
}

function save(home: string, db: Database): void {
  saveDatabase(home, db);
}

function expectNoPositional(positional: string[], command: string): void {
  if (positional.length > 0) {
    throw new UsageError(`"${command}" takes no arguments, got "${positional.join(" ")}"`);
  }
}

/** When no habit is named: pick the only habit scheduled that day, or explain. */
function soleHabitForDate(db: Database, date: string): Habit {
  const scheduled = db.habits.filter((habit) => {
    const createdOn = localDateKey(new Date(habit.createdAt));
    return date >= createdOn && isScheduled(habit.schedule, date);
  });
  if (scheduled.length === 1) return scheduled[0];
  if (scheduled.length === 0) {
    throw new UsageError(`no habits are scheduled on ${date}; specify one by id or name`);
  }
  throw new UsageError(
    `several habits are scheduled on ${date}; specify one: ${scheduled.map((h) => `${h.id} (${h.name})`).join(", ")}`,
  );
}

function cmdAdd(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { schedule: "string", target: "number" });
  const name = parsed.positional.join(" ").trim();
  if (name === "") throw new UsageError('missing habit name, e.g. habitloop add "Read 20 pages"');
  const schedule = usage(() => parseSchedule(flagString(parsed, "schedule") ?? "daily"));
  const target = flagNumber(parsed, "target") ?? 1;
  const db = load(ctx.home);
  const habit = addHabit(db, { name, schedule, target, now: ctx.clock.now() });
  save(ctx.home, db);
  ctx.io.out(`Added ${habit.id}: ${habit.name} (${formatSchedule(habit.schedule)}, target ${habit.target})`);
  return 0;
}

function cmdEdit(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { name: "string", schedule: "string", target: "number" });
  const ref = parsed.positional.join(" ").trim();
  if (ref === "") throw new UsageError("missing habit id or name, e.g. habitloop edit h1 --target 8");
  const name = flagString(parsed, "name");
  const scheduleText = flagString(parsed, "schedule");
  const target = flagNumber(parsed, "target");
  if (name === undefined && scheduleText === undefined && target === undefined) {
    throw new UsageError("nothing to change: pass --name, --schedule and/or --target");
  }
  const db = load(ctx.home);
  const { habit, changed } = editHabit(db, ref, {
    name,
    schedule: scheduleText === undefined ? undefined : usage(() => parseSchedule(scheduleText)),
    target,
  });
  if (changed.length > 0) save(ctx.home, db);
  ctx.io.out(
    changed.length === 0
      ? `No change to ${habit.id}: ${habit.name} (${formatSchedule(habit.schedule)}, target ${habit.target})`
      : `Updated ${habit.id}: ${habit.name} (${formatSchedule(habit.schedule)}, target ${habit.target}) - changed ${changed.join(", ")}`,
  );
  return 0;
}

function cmdDone(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { at: "string", count: "number" });
  const ref = parsed.positional.join(" ").trim();
  const at = flagString(parsed, "at");
  const date = at === undefined ? ctx.today : usage(() => resolveDateInput(at, ctx.today));
  if (date > ctx.today) throw new UsageError(`cannot mark a future date (${date})`);
  const count = flagNumber(parsed, "count") ?? 1;
  if (count < 1) throw new UsageError("--count must be at least 1");
  const db = load(ctx.home);
  const habit = ref === "" ? soleHabitForDate(db, date) : resolveHabit(db, ref);
  const result = recordDone(db, habit.id, { date, count, now: ctx.clock.now() });
  save(ctx.home, db);
  const { entry } = result;
  if (result.completed) {
    ctx.io.out(`[x] ${habit.name} - ${date} complete (${entry.count}/${entry.target})`);
  } else {
    ctx.io.out(`[~] ${habit.name} - ${date} ${entry.count}/${entry.target}`);
  }
  return 0;
}

function cmdUndo(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { at: "string", count: "number" });
  const ref = parsed.positional.join(" ").trim();
  const at = flagString(parsed, "at");
  const date = at === undefined ? ctx.today : usage(() => resolveDateInput(at, ctx.today));
  const count = flagNumber(parsed, "count");
  if (count !== undefined && count < 1) throw new UsageError("--count must be at least 1");
  const db = load(ctx.home);

  let habit: Habit;
  if (ref !== "") {
    habit = resolveHabit(db, ref);
  } else {
    const withEntry = db.habits.filter((candidate) => candidate.entries[date] !== undefined);
    if (withEntry.length === 1) {
      habit = withEntry[0];
    } else if (withEntry.length === 0) {
      throw new UsageError(`nothing recorded on ${date}`);
    } else {
      throw new UsageError(
        `several habits have an entry on ${date}; specify one: ${withEntry.map((h) => `${h.id} (${h.name})`).join(", ")}`,
      );
    }
  }

  const result = recordUndo(db, habit.id, { date, count, now: ctx.clock.now() });
  if (result.entry === undefined) {
    ctx.io.err(`nothing to undo for "${habit.name}" on ${date}`);
    return 1;
  }
  save(ctx.home, db);
  if (result.removed) {
    ctx.io.out(`Removed ${habit.name} entry for ${date}`);
  } else {
    ctx.io.out(`Reduced ${habit.name} to ${result.entry.count}/${result.entry.target} on ${date}`);
  }
  return 0;
}

function cmdList(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args);
  expectNoPositional(parsed.positional, "list");
  const db = load(ctx.home);
  for (const line of renderList(db.habits, ctx.today)) ctx.io.out(line);
  return 0;
}

function cmdWeek(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args);
  expectNoPositional(parsed.positional, "week");
  const db = load(ctx.home);
  for (const line of renderWeek(db.habits, ctx.today)) ctx.io.out(line);
  return 0;
}

function cmdStats(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args);
  const ref = parsed.positional.join(" ").trim();
  const db = load(ctx.home);
  const lines = ref === "" ? renderStatsTable(db.habits, ctx.today) : renderHabitStats(resolveHabit(db, ref), ctx.today);
  for (const line of lines) ctx.io.out(line);
  return 0;
}

function cmdHistory(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { month: "string" });
  const month = flagString(parsed, "month") ?? monthOf(ctx.today);
  if (!isValidMonth(month)) throw new UsageError(`invalid month "${month}" (expected YYYY-MM)`);
  const db = load(ctx.home);
  for (const line of renderHistory(db.habits, month)) ctx.io.out(line);
  return 0;
}

function cmdRm(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { yes: "boolean" });
  const ref = parsed.positional.join(" ").trim();
  if (ref === "") throw new UsageError("missing habit id or name, e.g. habitloop rm h1");
  const db = load(ctx.home);
  const habit = resolveHabit(db, ref);
  if (!flagBoolean(parsed, "yes")) {
    const days = Object.keys(habit.entries).length;
    ctx.io.out(`Would remove ${habit.id}: ${habit.name} (${days} recorded ${days === 1 ? "day" : "days"}).`);
    ctx.io.out("Re-run with --yes to delete it. This cannot be undone.");
    return 0;
  }
  removeHabit(db, habit.id);
  save(ctx.home, db);
  ctx.io.out(`Removed ${habit.id}: ${habit.name}`);
  return 0;
}

function cmdExport(args: string[], ctx: CommandContext): number {
  const parsed = parseArgs(args, { json: "boolean", csv: "boolean" });
  expectNoPositional(parsed.positional, "export");
  if (flagBoolean(parsed, "json") && flagBoolean(parsed, "csv")) {
    throw new UsageError("choose one of --json or --csv");
  }
  const db = load(ctx.home);
  ctx.io.out(flagBoolean(parsed, "csv") ? renderExportCsv(db) : renderExportJson(db));
  return 0;
}
