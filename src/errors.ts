import type { Habit } from "./types.ts";

/** Bad command-line input. Exit code 2. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/** The data file is missing something, corrupt, or from an unknown schema version. Exit code 1. */
export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

/** A habit reference matched nothing. Exit code 1. */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** A habit reference matched more than one habit. Exit code 1. */
export class AmbiguousError extends Error {
  readonly candidates: Habit[];

  constructor(message: string, candidates: Habit[]) {
    super(message);
    this.name = "AmbiguousError";
    this.candidates = candidates;
  }
}
