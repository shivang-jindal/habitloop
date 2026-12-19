import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Database, Entry, Habit } from "../src/types.ts";

export const CLI_PATH = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

export interface TempHome {
  home: string;
  cleanup(): void;
}

export function tempHome(): TempHome {
  const home = mkdtempSync(join(tmpdir(), "habitloop-test-"));
  return { home, cleanup: () => rmSync(home, { recursive: true, force: true }) };
}

export function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    name: "Read",
    schedule: { kind: "daily" },
    target: 1,
    createdAt: "2026-12-01T12:00:00",
    entries: {},
    ...overrides,
  };
}

export function makeEntry(count: number, target = 1, at = "2026-12-01T12:00:00"): Entry {
  return { count, target, at };
}

export function makeDatabase(habits: Habit[] = []): Database {
  const maxId = habits.reduce((max, habit) => Math.max(max, Number(habit.id.slice(1)) || 0), 0);
  return { schemaVersion: 1, nextId: maxId + 1, habits };
}

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function runCli(
  args: string[],
  options: { home: string; now?: string; env?: Record<string, string> },
): CliResult {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      HABITLOOP_HOME: options.home,
      HABITLOOP_NOW: options.now ?? "2026-12-19T10:00:00",
      ...options.env,
    },
  });
  return { code: result.status ?? -1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}
