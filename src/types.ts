/** A habit's repeat rule. */
export type Schedule =
  | { kind: "daily" }
  | { kind: "weekdays" }
  | { kind: "weekly"; days: number[] }; // 0 = Sunday .. 6 = Saturday

/** One day's record for a habit. The target is stored per entry so history never rewrites itself. */
export interface Entry {
  count: number;
  target: number;
  at: string; // ISO timestamp of the last update
}

export interface Habit {
  id: string; // h1, h2, ...
  name: string;
  schedule: Schedule;
  target: number; // units needed per day to count as done
  createdAt: string; // ISO timestamp
  entries: Record<string, Entry>; // key: local date YYYY-MM-DD
}

export interface Database {
  schemaVersion: number;
  nextId: number;
  habits: Habit[];
}
