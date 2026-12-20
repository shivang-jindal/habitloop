import { UsageError } from './errors.ts';

export const SHELLS = ['bash', 'zsh', 'fish', 'powershell'] as const;
export type Shell = (typeof SHELLS)[number];

interface CommandSpec {
  name: string;
  description: string;
  flags?: string[];
}

/** The completion surface; keep in sync with the commands in commands.ts. */
export const COMMANDS: readonly CommandSpec[] = [
  { name: 'add', description: 'Create a habit', flags: ['--schedule', '--target'] },
  { name: 'edit', description: 'Change a habit', flags: ['--name', '--schedule', '--target'] },
  { name: 'done', description: 'Mark a habit done', flags: ['--at', '--count'] },
  { name: 'undo', description: 'Undo a completion', flags: ['--at', '--count'] },
  { name: 'list', description: "Today's habits with streaks" },
  { name: 'week', description: 'Grid of the last 7 days' },
  { name: 'stats', description: 'Streaks, completion rate, best weekday' },
  { name: 'history', description: 'Month log', flags: ['--month'] },
  { name: 'rm', description: 'Remove a habit', flags: ['--yes'] },
  { name: 'export', description: 'Dump all data', flags: ['--json', '--csv'] },
  { name: 'completions', description: 'Print a shell completion script' },
  { name: 'help', description: 'Show help' },
  { name: 'version', description: 'Show the version' },
];

const PROGRAM = 'habitloop';

export function isShell(value: string): value is Shell {
  return (SHELLS as readonly string[]).includes(value);
}

function commandWords(): string[] {
  return COMMANDS.map((command) => command.name);
}

function flagsFor(command: CommandSpec): string[] {
  return [...(command.flags ?? []), '--help'];
}

function bash(): string {
  const cases = COMMANDS.map((command) => {
    return `    ${command.name}) COMPREPLY=( $(compgen -W "${flagsFor(command).join(' ')}" -- "$cur") ) ;;`;
  }).join('\n');
  return `# bash completion for ${PROGRAM}
_${PROGRAM}() {
  local cur cmd
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"
  cmd="\${COMP_WORDS[1]}"

  if [ "$COMP_CWORD" -eq 1 ]; then
    COMPREPLY=( $(compgen -W "${commandWords().join(' ')}" -- "$cur") )
    return 0
  fi

  case "$cmd" in
${cases}
  esac
  return 0
}
complete -F _${PROGRAM} ${PROGRAM}
`;
}

function zsh(): string {
  const commandList = COMMANDS.map(
    (command) => `    '${command.name}:${command.description.replace(/'/g, '')}'`,
  ).join('\n');
  const cases = COMMANDS.map((command) => {
    const flags = flagsFor(command)
      .map((flag) => `'${flag}[${flag.replace(/^--/, '')}]'`)
      .join(' ');
    return `    ${command.name}) _arguments ${flags} ;;`;
  }).join('\n');
  return `#compdef ${PROGRAM}
# zsh completion for ${PROGRAM}

_${PROGRAM}() {
  local -a commands
  commands=(
${commandList}
  )

  if (( CURRENT == 2 )); then
    _describe 'command' commands
    return
  fi

  case "$words[2]" in
${cases}
  esac
}

_${PROGRAM} "$@"
`;
}

const BOOLEAN_FLAGS = new Set(['--yes', '--json', '--csv', '--help']);

function fish(): string {
  const lines = [`# fish completion for ${PROGRAM}`, `complete -c ${PROGRAM} -f`];
  for (const command of COMMANDS) {
    lines.push(
      `complete -c ${PROGRAM} -n '__fish_use_subcommand' -a ${command.name} -d '${command.description.replace(/'/g, '')}'`,
    );
  }
  for (const command of COMMANDS) {
    for (const flag of flagsFor(command)) {
      const short = flag.replace(/^--/, '');
      const takesValue = !BOOLEAN_FLAGS.has(flag);
      lines.push(
        `complete -c ${PROGRAM} -n '__fish_seen_subcommand_from ${command.name}' -l ${short}${takesValue ? ' -r' : ''} -d '${short}'`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

function powershell(): string {
  const cases = COMMANDS.map((command) => `    '${command.name}' { @('${flagsFor(command).join("', '")}') }`).join('\n');
  return `# powershell completion for ${PROGRAM}
Register-ArgumentCompleter -Native -CommandName ${PROGRAM} -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  $elements = @($commandAst.CommandElements | ForEach-Object { $_.ToString() })

  if ($elements.Count -le 2) {
    @('${commandWords().join("', '")}') |
      Where-Object { $_ -like "$wordToComplete*" } |
      ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
    return
  }

  $flags = switch ($elements[1]) {
${cases}
    default { @() }
  }

  $flags |
    Where-Object { $_ -like "$wordToComplete*" } |
    ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterName', $_) }
}
`;
}

/** Returns a completion script for `shell`, or throws a UsageError for an unknown shell. */
export function completionScript(shell: string): string {
  if (!isShell(shell)) {
    throw new UsageError(`unknown shell "${shell}" (expected ${SHELLS.join(', ')})`);
  }
  switch (shell) {
    case 'bash':
      return bash();
    case 'zsh':
      return zsh();
    case 'fish':
      return fish();
    case 'powershell':
      return powershell();
  }
}
