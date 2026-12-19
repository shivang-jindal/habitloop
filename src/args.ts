import { UsageError } from "./errors.ts";

export type FlagType = "string" | "number" | "boolean" | "string[]";
export type FlagSpec = Record<string, FlagType>;

export interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | number | boolean | string[]>;
}

/**
 * Minimal argv parser: --flag value, --flag=value, boolean flags, repeated
 * flags collected as string[], and `--` to stop option parsing.
 */
export function parseArgs(argv: string[], spec: FlagSpec = {}): ParsedArgs {
  const positional: string[] = [];
  const flags: ParsedArgs["flags"] = {};
  let onlyPositional = false;
  let index = 0;

  while (index < argv.length) {
    const token = argv[index];
    if (onlyPositional) {
      positional.push(token);
      index += 1;
      continue;
    }
    if (token === "--") {
      onlyPositional = true;
      index += 1;
      continue;
    }
    if (token.startsWith("--")) {
      const equals = token.indexOf("=");
      const name = equals === -1 ? token.slice(2) : token.slice(2, equals);
      const inline = equals === -1 ? undefined : token.slice(equals + 1);
      const type = spec[name];
      if (type === undefined) throw new UsageError(`unknown option "--${name}"`);

      if (type === "boolean") {
        if (inline !== undefined) throw new UsageError(`--${name} does not take a value`);
        flags[name] = true;
        index += 1;
        continue;
      }

      const raw = inline ?? argv[index + 1];
      // A following option is a forgotten value, not a value.
      if (raw === undefined || (inline === undefined && raw.startsWith("--"))) {
        throw new UsageError(`--${name} needs a value`);
      }
      if (inline === undefined) index += 1;

      if (type === "number") {
        if (!/^-?\d+$/.test(raw)) throw new UsageError(`--${name} expects a whole number, got "${raw}"`);
        flags[name] = Number(raw);
      } else if (type === "string[]") {
        const existing = Array.isArray(flags[name]) ? (flags[name] as string[]) : [];
        flags[name] = [...existing, raw];
      } else {
        flags[name] = raw;
      }
      index += 1;
      continue;
    }
    if (token.startsWith("-") && token !== "-") throw new UsageError(`unknown option "${token}"`);
    positional.push(token);
    index += 1;
  }

  return { positional, flags };
}

export function flagString(parsed: ParsedArgs, name: string): string | undefined {
  const value = parsed.flags[name];
  return typeof value === "string" ? value : undefined;
}

export function flagNumber(parsed: ParsedArgs, name: string): number | undefined {
  const value = parsed.flags[name];
  return typeof value === "number" ? value : undefined;
}

export function flagBoolean(parsed: ParsedArgs, name: string): boolean {
  return parsed.flags[name] === true;
}
