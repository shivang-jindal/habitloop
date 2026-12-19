/** Injectable time source so streak maths and tests never depend on the wall clock. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

/** A clock frozen at one instant, optionally offset per call by `stepMs`. */
export function fixedClock(iso: string, stepMs = 0): Clock {
  const base = new Date(iso);
  if (Number.isNaN(base.getTime())) {
    throw new Error(`invalid clock time: "${iso}" (expected an ISO date/time)`);
  }
  let calls = 0;
  return {
    now: () => new Date(base.getTime() + stepMs * calls++),
  };
}

/**
 * Clock from the environment. HABITLOOP_NOW overrides "now" with an ISO
 * timestamp - useful for tests, demos and backfilling scenarios.
 */
export function clockFromEnv(env: Record<string, string | undefined>): Clock {
  const override = env.HABITLOOP_NOW;
  if (override === undefined || override.trim() === "") return systemClock;
  return fixedClock(override);
}
