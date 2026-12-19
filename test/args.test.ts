import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/args.ts";

test("a value option does not take the next option as its value", () => {
  assert.throws(
    () => parseArgs(["--at", "--count", "2"], { at: "string", count: "number" }),
    /--at needs a value/,
  );
});

test("inline values and repeated string flags", () => {
  const parsed = parseArgs(["--at=2026-12-01", "--tag", "a", "--tag", "b"], { at: "string", tag: "string[]" });
  assert.equal(parsed.flags.at, "2026-12-01");
  assert.deepEqual(parsed.flags.tag, ["a", "b"]);
});
