import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli, tempHome } from "./helpers.ts";
import { COMMANDS, completionScript, SHELLS } from "../src/completions.ts";

function withHome(fn: (home: string) => void): void {
  const { home, cleanup } = tempHome();
  try {
    fn(home);
  } finally {
    cleanup();
  }
}

test("every shell script names the program and every command", () => {
  for (const shell of SHELLS) {
    const script = completionScript(shell);
    assert.ok(script.includes("habitloop"), `${shell} names the program`);
    for (const command of COMMANDS) {
      assert.ok(script.includes(command.name), `${shell} completes "${command.name}"`);
      for (const flag of command.flags ?? []) {
        const expected = shell === "fish" ? `-l ${flag.slice(2)}` : flag;
        assert.ok(script.includes(expected), `${shell} completes ${flag} for ${command.name}`);
      }
    }
  }
});

test("each shell gets its own idiomatic script", () => {
  assert.match(completionScript("bash"), /^# bash completion for habitloop\n_habitloop\(\)/);
  assert.match(completionScript("bash"), /complete -F _habitloop habitloop\n$/);
  assert.match(completionScript("zsh"), /^#compdef habitloop\n/);
  assert.match(completionScript("fish"), /^# fish completion for habitloop\n/);
  assert.match(completionScript("powershell"), /Register-ArgumentCompleter -Native -CommandName habitloop/);
});

test("completions prints a script for every shell", () =>
  withHome((home) => {
    for (const shell of SHELLS) {
      const result = runCli(["completions", shell], { home });
      assert.equal(result.code, 0, shell);
      assert.equal(result.stderr, "");
      assert.ok(result.stdout.length > 0);
    }
  }));

test("an unknown shell is a usage error listing the supported shells", () =>
  withHome((home) => {
    const result = runCli(["completions", "tcsh"], { home });
    assert.equal(result.code, 2);
    assert.match(result.stderr, /unknown shell "tcsh" \(expected bash, zsh, fish, powershell\)/);
  }));

test("completions without a shell or with extras is a usage error", () =>
  withHome((home) => {
    assert.equal(runCli(["completions"], { home }).code, 2);
    assert.equal(runCli(["completions", "bash", "zsh"], { home }).code, 2);
    assert.equal(runCli(["completions", "bash", "--target", "3"], { home }).code, 2);
  }));

test("help lists the completions command", () =>
  withHome((home) => {
    assert.match(runCli(["--help"], { home }).stdout, /completions <bash\|zsh\|fish\|powershell>/);
  }));
