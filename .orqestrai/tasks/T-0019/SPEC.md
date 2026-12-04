---
id: T-0019
status: approved
risk: medium
---

# Rex as a second session host for orq new, resume and clean

## Open decisions
None.

## Decisions
- Brief (approved): Q1-Q6.
- Q8 Rex facts: build on the guess for now. `rex ls --json` is assumed to be
  `{"sessions":[{"label":…,"windows":[{"label":…}]}]}`; no command to close a window is known,
  so `orq clean` leaves the Rex window open and says so. A real Rex is checked at the PR (V5).
- Q9 Acceptance criteria: yes, AC1-AC9 as below.
- Q10 Seams: yes, the `orq` command as a process with a fake `rex`; real Rex manual at the PR.
- Decided by me (reversible):
  - The harness argv keeps `env ORQ_TASK=… ORQ_STATE=…` inside it, as with hc, instead of
    `--env` flags: one place builds the env for every host.
  - The `rex` binary is a setting `rex` (ORQ_REX, default `rex`), like `hc`: tests point it
    at a fake, a user can name a path.
  - The host setting is `host` -> ORQ_SESSION_HOST (`ORQ_HOST` is too generic a name).
  - The port keeps its `space` field: the glossary's *project's space* now covers a Rex session.
  - `orq resume` and `orq clean` need orq-server and have no tests today (T-0018 removes the
    server). They get Rex through the same host layer as `orq new`, with no change to the
    commands. "A window already open is left alone" is proven through `orq new` (the fake
    lists a window with the next id); `orq clean` gets one integration test with a server;
    `orq resume` on Rex is part of the manual check V5.

## Acceptance criteria
- **AC1** With `host = "rex"`, `orq new` opens a window labelled `T-NNNN` in the project's Rex
  session: `rex window new -s <session> T-NNNN --cwd <home repo> --focus=false -- <harness
  command>`, where the harness command sets ORQ_TASK and ORQ_STATE (claude or agy, with the
  sandbox prefix). orq says it started the window.
- **AC2** When the project's Rex session is not listed by `rex ls --json`, orq first runs
  `rex new <session> --cwd <home repo>`, then opens the window.
- **AC3** `orq resume` opens the window through the same host. When a window labelled with the
  task's id is already in the session, orq opens no second one and says it is already running.
- **AC4** `orq clean` with Rex leaves the task's window open and says so (no close command known).
- **AC5** Failures: rex exits 4 -> `orq:` message that the Rex server is not reachable, with
  the command to run by hand, a non-zero exit, the task's STATE and worktree kept. rex is not
  installed -> the command to run by hand, exit 0 (as with hc). Any other rex failure ->
  `orq: <what>: <rex's stderr>`, non-zero exit.
- **AC6** The project's session name is the project key `session`, else `herdr_session`, else
  the checkout's folder name; the same rule names the Herdr space.
- **AC7** Without `host`, orq uses herdr-core as before and never calls rex. `host` other than
  `herdr` or `rex` is a settings error (exit 2, the message names the allowed values).
- **AC8** In an empty orq home the first task is T-0100; numbering continues from the highest
  task folder.
- **AC9** README has a section "Rex (macOS and Linux)": install orq from a checkout, the
  `host` / `rex` / `home` settings and the `session` key, run orq from a Claude session inside a
  Rex terminal; on the VPS the Mac app connects over SSH and rex runs on the VPS.

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| open a task session on Rex (`orq new`, `orq resume`) | integration | the hard part is the contract with rex: list, create the session, open the window, each exit code |
| close a task session on Rex (`orq clean`) | integration | a call to the host; today only a message |
| read `host`, `rex`, `session` settings | n/a - boundary parsing of config, no operation of its own |
| number a new task | contention (unchanged) | two launches race for an id; already solved by `mkdir` claim; only the first number changes |

## Seams
- `orq new|clean …` run as a process (`test/orq.ts`), with `ORQ_REX` pointing at a fake `rex`
  that logs its args and answers `ls --json` from a file and can exit with a given code per
  subcommand. Tests there catch the rex calls, the messages and exit codes, and the settings.

## Behaviors
- **B1 (AC2)** A missing Rex session is created before the window opens.
  Given `host = "rex"` and a fake whose `ls` lists no session `p`. When `orq new --project p …`.
  Then the log shows `new p --cwd <home>` and then `window new -s p T-0100 …`.
  Level: integration. Seam: orq CLI. Pattern: invisible side effect (the fake's log).
- **B2 (AC5)** An unreachable Rex server stops the session with a clear message.
  Given the fake's `ls` exits 4. When `orq new`. Then exit is non-zero, stderr says the Rex
  server is not reachable and shows `cd <home> && env ORQ_TASK=T-0100 …`, no `window new` is
  logged, STATE says `status: TODO` and the worktree exists.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B3 (AC5)** Without rex, orq prints the command to run by hand.
  Given `ORQ_REX=orq-test-no-rex`. When `orq new`. Then exit 0 and stdout shows the hand command.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B4 (AC5)** A failing `rex window new` is an error with rex's message.
  Given the fake's `window` exits 1 with stderr `boom`. When `orq new`. Then exit non-zero and
  stderr is `orq: cannot start T-0100: boom`.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B5 (AC6)** The project key `session` names the Rex session, and wins over `herdr_session`.
  Given `.orqestrai/config.toml` with `session = "meals"` and `herdr_session = "old"`. When
  `orq new`. Then the window opens with `-s meals`.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B6 (AC6)** The project key `session` also names the Herdr space.
  Given no `host`, the fake hc with an open space `meals`, and `session = "meals"`. When
  `orq new`. Then `hc run` carries the label of space `meals`.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B7 (AC7)** Without `host`, rex is never called.
  Given no `host`, a fake hc with the space open and a fake rex. When `orq new`. Then `hc run`
  is logged and the rex log is empty.
  Level: integration. Seam: orq CLI. Pattern: expected no-op (paired with B9).
- **B8 (AC7)** An unknown host is a settings error.
  Given the settings file `host = "tmux"`. When any `orq` command. Then exit 2 and stderr names
  `herdr` and `rex`.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B9 (AC1)** `orq new` with Rex opens the task's window in the project's session.
  Given `host = "rex"` and a fake whose `ls` lists session `p`. When `orq new --project p …`.
  Then the log has `window new -s p T-0100 --cwd <home> --focus=false -- env ORQ_TASK=T-0100
  ORQ_STATE=<orq home>/tasks/T-0100/STATE claude …` and stdout says the window started.
  Level: e2e (written in verify). Seam: orq CLI. Pattern: invisible side effect.
- **B10 (AC3)** A task window that is already open is left alone.
  Given the fake lists session `p` with a window `T-0100`. When `orq new` (it gets T-0100).
  Then no `window new` is logged and stdout says T-0100 is already running.
  Level: e2e (written in verify). Seam: orq CLI. Pattern: expected no-op (paired with B9).
- **B11 (AC4)** `orq clean` on Rex leaves the window and says so.
  Given orq-server with a dropped task, `host = "rex"`. When `orq clean <id>`. Then stdout
  says the Rex window is left open and no rex call other than `ls` is logged.
  Level: integration. Seam: orq CLI (with `startServerOn`). Pattern: none.
- **B12 (AC8)** New tasks start at T-0100.
  Given an empty orq home. When `orq new` twice. Then the ids are T-0100 and T-0101; with a
  folder T-0142 the next is T-0143.
  Level: integration (the existing numbering test in `test/new.test.ts`). Seam: orq CLI. Pattern: history-dependent.

## Design
- A second SessionHost adapter, `RexSessionHost` (`sessions/adapters/rex/`), next to
  `HcSessionHost`; the CLI picks one from `host`, like `HarnessLayer` picks the harness.
  The port does not change. (ADR 0003: ports and adapters.)
- The guessed `rex ls --json` shape is one Schema in the adapter, so a correction after the
  real check (V5) touches one place.
- Exit codes of rex are a small table in the adapter: 127 -> hand command, 4 -> not reachable,
  other non-zero -> error with stderr.
- `projectSpace` reads `session`, then `herdr_session`, then the folder name: one rule for both
  hosts.
- The first task number is a constant; the old backlog went up to T-0021.

## Tasks
### Wave 1
- **W1.1** Settings `host` (herdr | rex) and `rex` (path), as ORQ_SESSION_HOST and ORQ_REX in
  OrqConfig. Touches: `core/config/settings.ts`, `core/config/config.ts`, `test/config.test.ts`.
  Serves: AC7. Tests: B8.
- **W1.2** Project key `session` for the space. Touches: `cli/git.ts`, `test/herdr.test.ts`.
  Serves: AC6. Tests: B6.
- **W1.3** First task number T-0100. Touches: `core/tasks/state.ts`, `test/new.test.ts` (its
  numbering test), `.claude/skills/verify-cli/SKILL.md` (the "start at" line). Serves: AC8.
  Tests: B12 (the existing numbering test, moved to T-0100).

### Wave 2
- **W2.1** The Rex adapter and the host choice in the CLI. Touches:
  `core/sessions/adapters/rex/rex.ts` (new), `cli/cli.ts` (host layer), `test/rex.test.ts`
  (new, with the fake rex). Serves: AC1-AC5, AC7. Tests: B1, B2, B3, B4, B5, B7, B11.
- **W2.2** Docs: README section "Rex (macOS and Linux)" and the `host` / `rex` settings in
  Configure; verify-cli skill: the fake rex (log, `ls` file, per-subcommand exit);
  `.orqestrai/testing.md`: the fake rex line. Touches: `README.md`,
  `.claude/skills/verify-cli/SKILL.md`, `.orqestrai/testing.md`. Serves: AC9.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1 | cli | e2e | set `host = "rex"`, fake rex lists session `p`; `orq new --project p …`; read the rex log and stdout | e2e test; the rex log |
| V2 | AC3 | cli | e2e | fake rex lists window `T-0100` in `p`; `orq new`; no `window new` in the log, stdout says already running | e2e test |
| V3 | AC2, AC4-AC8 | cli | e2e | run the integration tests B1-B8, B11, B12 and the whole suite | `bun test` output |
| V4 | AC9 | cli | driven | read the README section; follow its settings on a temp `HOME` with the fake rex and see `orq new` open a window. Driven: it judges prose | the section; a run log |
| V5 | AC1-AC4 | cli | manual | the user, at the PR: on the Mac in a Rex terminal and on the VPS, set `host = "rex"`, run `orq new`, `orq resume`, `orq clean`; the window opens in the project's session. Manual: no agent machine has Rex, and the `ls --json` shape is a guess | the user's word at the PR |

## Risk
medium: the rex contract (`ls --json` shape, `--cwd`, `--focus=false`) is a guess until V5.
Blast radius: only users with `host = "rex"`; Herdr users keep today's path (B7), except new
task numbers from T-0100 and the extra `session` key. Priority: next after T-0017, before T-0018.

## Assumptions
- `rex ls --json` is `{"sessions":[{"label":…,"windows":[{"label":…}]}]}`; rex has no command to
  close a window; `rex window new` and `rex new` accept `--cwd` (the docs show `-c DIR`).
- `rex window new -s <label>` targets a session by its label.
- `rex` is on PATH where orq runs (inside a Rex terminal), or the `rex` setting names it.

## Impl notes
<Written in impl, after approval: reversible decisions the spec did not give.
`<W1.2>: <decision>, because <reason>`. Empty at the gate.>
