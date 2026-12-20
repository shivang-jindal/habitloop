# habitloop

A local-first habit tracker for your terminal - an open-source replacement for
the paid tiers of Streaks and Habitica.

One JSON file on your machine, no account, no sync service, no subscription.
Streaks that understand schedules (weekends off, gym on Mondays and Wednesdays),
partial credit for count-based habits, and a week grid you can read at a glance.

Requires **Node 24+**. Zero dependencies, no build step - Node runs the
TypeScript directly.

## Install

```sh
git clone https://github.com/shivang-jindal/habitloop
cd habitloop
npm link          # puts `habitloop` on your PATH
```

Or run it in place without linking:

```sh
node src/cli.ts --help
```

## Quick start

```sh
habitloop add "Read 20 pages" --schedule weekdays
habitloop add Water --target 8
habitloop done Water --count 3
habitloop list
```

## Commands

| Command | What it does |
| --- | --- |
| `add <name>` | Create a habit. `--schedule daily\|weekdays\|weekly:mon,wed`, `--target n` |
| `edit <id\|name>` | Change a habit's `--name`, `--schedule` or `--target`. The id and recorded days stay |
| `done [id\|name]` | Mark done. `--at <date>` backfills, `--count n` adds toward the target |
| `undo [id\|name]` | Clear a day, or `--count n` subtract units. `--at <date>` picks the day |
| `list` | Today's habits with checkboxes, progress bars and streaks |
| `week` | Grid of the last 7 days |
| `stats [id\|name]` | Current/longest streak, completion rate, best weekday |
| `history` | Month log. `--month YYYY-MM` (default: current month) |
| `rm <id\|name>` | Remove a habit. Previews by default; add `--yes` to delete |
| `export` | Dump everything. `--json` (default) or `--csv` |
| `completions <shell>` | Print a completion script for bash, zsh, fish or PowerShell |

Habits are addressed by id (`h1` or just `1`) or by name (or a unique name
prefix). When you leave the habit out of `done`/`undo`, it is inferred only if
exactly one habit is due (or recorded) that day.

Dates accept `YYYY-MM-DD`, `today` and `yesterday`.

### Shell completions

```sh
# bash
habitloop completions bash > ~/.local/share/bash-completion/completions/habitloop

# zsh (a directory on your $fpath)
habitloop completions zsh > "${fpath[1]}/_habitloop"

# fish
habitloop completions fish > ~/.config/fish/completions/habitloop.fish

# PowerShell (appended to your profile)
habitloop completions powershell >> $PROFILE
```

## Examples

Real output, from a week of tracked data:

```text
$ habitloop list
Today, Sat Dec 19, 2026

[-] Read 20 pages  not scheduled today
[~] Water          [####------] 3/8  ^ 1d
[-] Gym            not scheduled today

0/1 done today
```

```text
$ habitloop week
Last 7 days (2026-12-13 .. 2026-12-19)

Habit          Sun Mon Tue Wed Thu Fri Sat
               13  14  15  16  17  18  19*
Read 20 pages  [.] [x] [x] [x] [x] [x] [-]
Water          [.] [x] [x] [x] [~] [x] [~]
Gym            [.] [x] [-] [x] [-] [x] [-]

[x] done  [~] partial  [ ] missed  [-] not scheduled  [.] not created yet
```

```text
$ habitloop stats
Habit          ID    Streak    Best   Rate
Read 20 pages  h1    ^^ 5d     5d     100%
Water          h2    ^ 1d      3d     67%
Gym            h3    ^^ 3d     3d     100%
```

```text
$ habitloop stats Water
Water (h2)
  schedule         daily
  target           8 per day
  created          2026-12-14
  current streak   ^ 1d
  longest streak   3 days
  completion       67% (4/6 scheduled days)
  best day         Mon (1)
  completed days   4
```

```text
$ habitloop history --month 2026-12
December 2026 (2026-12)

2026-12-14 Mon
  [x] Read 20 pages            1/1
  [x] Water                    8/8
  [x] Gym                      1/1
2026-12-17 Thu
  [x] Read 20 pages            1/1
  [~] Water                    4/8
...
6 days recorded, 14 entries.
```

```text
$ habitloop export --csv
habit_id,habit,schedule,date,count,target,completed
h1,Read 20 pages,weekdays,2026-12-14,1,1,true
h2,Water,daily,2026-12-14,8,8,true
h2,Water,daily,2026-12-17,4,8,false
...
```

`export --json` prints the whole database - a complete backup that can be
restored by copying it back to `habits.json`.

## Streak rules

- Only **scheduled days** count. Unscheduled days are skipped, never counted as
  misses: a Mon/Wed/Fri habit can keep a streak across the weekend.
- A day is complete only when its recorded count reaches the target
  (`done --count` gives partial credit; `[~]` shows progress).
- An unfinished **today** does not break the current streak - the day is not
  over yet.
- Streaks never reach back before the habit was created.

## Data and privacy

Everything lives in one JSON file:

| Platform | Default location |
| --- | --- |
| Windows | `%APPDATA%\habitloop\habits.json` |
| macOS | `~/Library/Application Support/habitloop/habits.json` |
| Linux | `$XDG_DATA_HOME/habitloop/habits.json` (or `~/.local/share/...`) |

Set `HABITLOOP_HOME` to put it somewhere else (a synced folder, a USB stick,
a test sandbox).

- Writes are atomic: temp file, `fsync`, rename. A crash mid-write cannot leave
  a half-written file.
- The file carries a `schemaVersion`. Old unversioned files are migrated on
  load; **unknown or newer versions are refused, never overwritten** - you get
  a report with the path and the version found.
- A corrupt file is reported and left untouched. Fix or move it, then retry.
- `HABITLOOP_NOW` overrides "now" with an ISO timestamp. It exists for tests and
  demos; normal use does not need it.

## Limits

Honest boundaries, so nothing surprises you later:

- **No reminders.** It is a CLI, not a background service - no notifications,
  no widgets, no menu bar app.
- **No sync between devices.** Put `HABITLOOP_HOME` in a synced folder if you
  want, but two machines writing at once will lose one side's update (the file
  is last-write-wins).
- **Editing is limited to `edit`.** Name, schedule and target can be changed;
  past days keep the target they were recorded against, and the id never
  changes.
- **No RPG layer.** No pets, parties or quests - the Habitica features this
  replaces are the tracking ones.
- **No streak freezes or vacation mode.** If you skip a scheduled day, the
  streak ends.
- **Local dates.** Day boundaries follow your machine's timezone; traveling
  across timezones can shift which day a completion lands on.
- **Backfill window.** `--at` only accepts dates on or after the habit's
  creation date, and never the future.
- **Targets are recorded per day.** Changing a target (by hand) does not rewrite
  past days; the next update to a day uses the current target.

## Development

No install step, no build step:

```sh
node --test              # the full suite
node --test --watch      # re-run on change
node src/cli.ts --help
```

## Layout

```text
src/
  cli.ts        entry point
  commands.ts   command dispatch and terminal IO
  habits.ts     habit operations: add, resolve, done, undo, remove
  streaks.ts    streak and stats maths
  schedule.ts   schedule parsing and matching
  dates.ts      local-date helpers (DST-safe day arithmetic)
  store.ts      JSON storage, schema migration, atomic writes
  render.ts     terminal output for each command
  format.ts     ASCII primitives: bars, streak flames, padding
  args.ts       flag parser
  clock.ts      injectable clock
  types.ts      data shapes
test/           node:test suite with a fake clock
```

## License

MIT - see [LICENSE](LICENSE).
