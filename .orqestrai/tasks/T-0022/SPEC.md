---
id: T-0022
status: approved
risk: medium
---

# orq new picks the session host from the terminal it runs in; a task keeps its host and agent

## Open decisions
None.

Facts found in plan (code):
- `orq resume` reads the task from orq-server (TaskStore), not from `~/.orq/tasks/<id>/STATE`.
  A task made by `orq new` (T-0100 and up) is not on the server, so `orq resume` cannot
  resume it today (`packages/cli/src/cli.ts` resume; ADR 0005).
- STATE belongs to the playbooks after `orq new` writes it (ADR 0005, docs/state.md), so a
  key orq adds there can be lost when a playbook rewrites the file.
- The host adapter is chosen once, for the whole program, from config (`HostLayer`,
  `HarnessLayer` in cli.ts); the settings file reaches config through `ORQ_SESSION_HOST` /
  `ORQ_AGENT`, which a hand-set variable overrides (`??=` in settings.ts).
- The tests inherit the environment of whoever runs them; in a Herdr terminal that includes
  `HC_TERMINAL_ID` (`test/orq.ts` clears only `ORQ_CONFIG` and `CLAUDE_CONFIG_DIR`).

## Decisions
(Q1-Q11 are in BRIEF.md.)
- Q12 Server tasks: unclear to the user; re-asked as Q15.
- Q13 Rex markers: user asked why; re-asked as Q16.
- Q14 Seams: yes - the `orq new` / `orq resume` commands as a process with fake hc and rex, and one pure function that picks host and agent.
- Q15 Old tasks: no - `orq resume` serves only tasks made by `orq new` (`~/.orq/tasks/<id>/`); tasks kept by orq-server are no longer resumed.
- Q16 Rex markers: user asked why orq needs to know it runs in Rex; re-asked as Q17.
- Q17 Detection: keep it. Herdr terminal = `HC_TERMINAL_ID` set; Rex terminal = `REX_BLOCK` or `REX_SESSION` set. The names are checked on a real Rex terminal at the PR (V5).

## Acceptance criteria
- **AC1** `orq new --host herdr|rex` opens the task session in that host, whatever the terminal and the `host` setting.
- **AC2** Without `--host`, `orq new` in a Herdr terminal (`HC_TERMINAL_ID` set) opens the session in herdr-core, and in a Rex terminal (`REX_BLOCK` or `REX_SESSION` set) in Rex, whatever the `host` setting.
- **AC3** Without `--host`, when both or neither terminal markers are set, the `host` setting decides; without it, herdr.
- **AC4** The agent is `--agent claude|agy`, else the `agent` setting, else claude. Nothing in the environment (`CLAUDECODE`, …) changes it.
- **AC5** `ORQ_SESSION_HOST` and `ORQ_AGENT` set in the environment change neither the host nor the agent.
- **AC6** An unknown `--host` or `--agent` value is an error naming the allowed values; no task folder or worktree is made.
- **AC7** `orq new` prints one line naming the host and the agent it chose and why (flag, terminal, settings, default), besides the task line and the host's message it prints today.
- **AC8** `orq resume <id>` of a task made by `orq new` reopens its session in the host and with the agent the task recorded, whatever the terminal and the settings; `--host` / `--agent` override them and become the task's record. It prints the same kind of line (why: task, flag). A task with no record (made before this change) uses the order of `orq new`.
- **AC9** `orq resume <id>` needs no orq-server. An id with no folder in `~/.orq/tasks`, or whose worktree is gone, is an error that says so; no session opens.
- **AC10** README has a section "One VPS, many devices" (the VPS runs Herdr and the Rex server; the Mac via the Rex app, Add Remote Host `ssh://`; the laptop via Herdr; the iPhone via the Rex iOS app; all over Tailscale; a task opens in the host of the terminal `orq new` runs in and stays there; `orq status` shows all tasks), and Configure documents `agent`, `[projects]`, `--host` and `--agent`.

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| choose host and agent | transformation | changes no state: inputs (flag, task record, terminal markers, settings) in, a choice and its reason out |
| `orq new` | integration | the hard part stays the order of git, the task folder and the session host (as today); this task adds a choice before it and a record after STATE |
| `orq resume` | integration | reads the task folder, then opens a session in an outside host; the failures are a missing folder, a gone worktree, a host that is not reachable |
| settings file → config | n/a | boundary parsing of `host` / `agent`, no operation of its own |

## Seams
- `orq new …` and `orq resume …` run as a process (`test/orq.ts`), with a temp `ORQ_HOME`, `ORQ_CONFIG`, the fake hc (`ORQ_HC`) and fake rex (`ORQ_REX`), and the terminal markers set in the child's environment: which host's fake was called, with which agent's command, what was printed, what the next resume does.
- The pure choice function (host and agent, with their reasons) in `packages/core/src/sessions/`: the combinations of flag, task record, terminal markers and settings.

## Behaviors
- **B1 (AC1, AC2, AC3, AC8)** The host is the first that applies: flag, task record (resume), terminal (exactly one marker), setting, herdr; each with its reason.
  Given the inputs as a table: flag none/herdr/rex × record none/herdr/rex × markers none/herdr/rex/both × setting none/herdr/rex (the rows that change the result). When the host is chosen. Then the host and the reason match the row.
  Level: unit. Seam: choice function. Pattern: multi-factor calculation.
- **B2 (AC4, AC8)** The agent is flag, task record, setting, claude; a marker never decides it.
  Given flag/record/setting rows, and `CLAUDECODE` set. When the agent is chosen. Then agent and reason match the row.
  Level: unit. Seam: choice function. Pattern: multi-factor calculation.
- **B3 (AC1, AC7)** `orq new --host rex` from a Herdr terminal with `host = "herdr"` opens a Rex window, not an hc terminal, and prints the choice line naming rex and the flag.
  Given a project and both fakes, `HC_TERMINAL_ID` set. When `orq new --host rex`. Then the fake rex log has the window, the fake hc log has no `run`, stdout has the line.
  Level: integration. Seam: `orq new`. Pattern: none.
- **B4 (AC3)** With both markers set and `host = "rex"`, `orq new` opens in Rex; with neither and no setting, in hc.
  Given both fakes. When `orq new` twice with those environments. Then the right fake was called each time, and the line names settings / default.
  Level: integration. Seam: `orq new`. Pattern: none.
- **B5 (AC4)** `orq new --agent agy` runs the agy command in the session; without the flag and with `agent = "agy"` it does too; with neither, claude.
  Given the fake hc. When `orq new` three ways. Then the logged session command starts with agy / agy / claude.
  Level: integration. Seam: `orq new`. Pattern: none.
- **B6 (AC5)** `ORQ_SESSION_HOST=rex` and `ORQ_AGENT=agy` in the environment, with no flag, no Rex marker and no setting, still give hc and claude.
  Given the fakes. When `orq new` with those variables. Then hc ran the claude command; rex was not called.
  Level: integration. Seam: `orq new`. Pattern: expected no-op (paired with B3/B5, where the effect happens).
- **B7 (AC6)** `orq new --host tmux` and `--agent gemini` fail with the allowed values; `ORQ_HOME/tasks` and the worktrees stay empty.
  Given a project. When `orq new` with a bad value. Then exit code is not 0, stderr names `herdr, rex` / `claude, agy`, no task folder.
  Level: integration. Seam: `orq new`. Pattern: none.
- **B8 (AC8)** `orq resume` from a Herdr terminal reopens a task that `orq new` started in Rex in Rex, with its agent, and prints the line with reason "task".
  Given `orq new --host rex --agent agy` (fake rex reports no window after, so resume opens one). When `orq resume <id>` with `HC_TERMINAL_ID` set and `host = "herdr"`. Then the fake rex opened the window with the agy command; hc was not called.
  Level: integration. Seam: `orq resume`. Pattern: history-dependent.
- **B9 (AC8)** `orq resume --host herdr` moves the task: it opens in hc, and the next `orq resume` with no flag opens in hc too.
  Given a task started in Rex. When resume with `--host herdr`, then resume again from a Rex terminal. Then both resumes call hc.
  Level: integration. Seam: `orq resume`. Pattern: history-dependent.
- **B10 (AC9)** `orq resume T-0999` (no folder) and `orq resume <id>` after its worktree is removed fail with a message naming the id / the worktree, and call no host; no orq-server runs in the test.
  Level: integration. Seam: `orq resume`. Pattern: none.
- **B11 (AC2, AC7)** e2e: from a Rex terminal, `orq new` opens the task in Rex and says why. Written in verify (V1).
- **B12 (AC8)** e2e: a task started from a Rex terminal resumes in Rex from a Herdr terminal. Written in verify (V2).

## Design
- **One pure choice function** in `packages/core/src/sessions/` returns, for host and agent, `{ value, reason }` with reason one of `flag | task | terminal | settings | default`, and a formatter for the line, e.g. `host rex (Rex terminal), agent claude (default)`. The order lives in one place, so new, resume and the line cannot disagree.
- **Terminal markers are read in config** (`HC_TERMINAL_ID`; `REX_BLOCK`, `REX_SESSION`), as two booleans: config owns `process.env` (CODING_STANDARDS rule 4).
- **The settings file's `host` / `agent` reach config only from the file**: `loadSettings` sets their variables from the file and removes them when the file has no such key, so a hand-set `ORQ_SESSION_HOST` / `ORQ_AGENT` never reaches config (AC5). The other keys keep `??=`.
- **The record is a file orq owns**, `~/.orq/tasks/<id>/SESSION`, with `host: <h>` and `agent: <a>`, written by `orq new` right after STATE and by `orq resume` when a flag changed it. Not STATE: the playbooks own STATE after `orq new` (ADR 0005). Unreadable or missing → no record.
- **Adapters per command**: `orq new` and `orq resume` provide the host and harness layers from the choice to `openSession`; the program-wide `HostLayer` stays for `orq clean` (server tasks), built from the `host` setting, else herdr.
- **`orq resume` reads the task folder**: STATE (project, playbook, worktree) and SESSION; the checkout for the space comes from `[projects]`. No orq-server (`withState` goes). Its code moves to its own module to keep `cli.ts` in budget.
- **Tests never inherit terminal markers**: `test/orq.ts` removes `HC_TERMINAL_ID`, `REX_BLOCK`, `REX_SESSION`, `ORQ_SESSION_HOST`, `ORQ_AGENT` from the test process env; a test sets the ones it needs.

## Tasks
### Wave 1
- **W1.1** The choice function and its line. Touches: `packages/core/src/sessions/choice.ts` (new), `test/choice.test.ts` (new). Serves: AC1–AC4, AC7, AC8. Tests: B1, B2.
- **W1.2** Config: terminal markers; `host`/`agent` only from the settings file; tests stop inheriting markers. Touches: `packages/core/src/config/config.ts`, `packages/core/src/config/settings.ts`, `test/config.test.ts`, `test/orq.ts`, the env clean-up lines in `test/herdr.test.ts` and `test/rex.test.ts`. Serves: AC5. Tests: config tests for the file-only `host`/`agent`; the existing suite stays green.
- **W1.3** README: "One VPS, many devices"; Configure gets `agent`, `[projects]`, `--host`, `--agent`; resume serves only `orq new` tasks. Touches: `README.md`. Serves: AC10. Tests: V4.

### Wave 2
- **W2.1** `orq new`: `--host`, `--agent`, the choice, the SESSION record, the line, adapters from the choice. Touches: `packages/cli/src/cli.ts`, `packages/cli/src/new.ts`, a small session-layer helper in `packages/cli/src/`, `test/new-host.test.ts` (new). Serves: AC1–AC7. Tests: B3–B7.

### Wave 3
- **W3.1** `orq resume` from the task folder: STATE + SESSION, `--host` / `--agent`, the line, no server. Touches: `packages/cli/src/resume.ts` (new), `packages/cli/src/cli.ts`, `test/resume.test.ts` (new). Serves: AC8, AC9. Tests: B8–B10.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC2, AC7 | cli | e2e | In a shell with `REX_BLOCK` set and `host = "herdr"` in the settings, run `orq new --project p --playbook feature "x"`: the fake rex gets the window for the task, fake hc gets nothing, and the output has a line naming rex and the Rex terminal | e2e test; its output |
| V2 | AC8 | cli | e2e | Start a task as in V1, then run `orq resume <id>` with `HC_TERMINAL_ID` set instead: the task's window opens in the fake rex again, and the line says the task decided | e2e test; its output |
| V3 | AC1, AC3, AC4, AC6 | cli | e2e | `orq new --host herdr --agent agy` from the Rex shell: the fake hc runs the agy command, the line names both flags; `orq new --host tmux`: error with `herdr, rex`, no task folder | e2e test; its output |
| V4 | AC10 | docs | manual | At the PR: read README: the "One VPS, many devices" section has the three devices, Tailscale, the host rule and `orq status`; Configure lists `agent`, `[projects]`, `--host`, `--agent`. Manual since Q19: no verify-docs skill, and one read costs less than one. | the user's word at the PR |
| V5 | AC2 | cli | manual | At the PR, on the VPS: run `env \| grep ^REX_` in a Rex terminal and `orq new` there; the task opens as a Rex window. No agent here has Rex or its docs (`rex` not installed, docs unreachable). | the user's word at the PR |

## Risk
medium: it changes how every task session is started and resumed. `orq resume` stops serving tasks kept by orq-server (Q15), and a hand-set `ORQ_SESSION_HOST` / `ORQ_AGENT` stops working, which can surprise a machine set up that way. The Rex marker names are not confirmed from Rex's docs (V5). Blast radius: `orq new` and `orq resume` on every machine; `orq clean` and `orq status` unchanged. Priority: it is what lets one VPS serve the Mac, laptop and iPhone.

## Assumptions
- Rex sets `REX_BLOCK` or `REX_SESSION` in its terminals (web search; checked at the PR, V5).
- A Herdr terminal always has `HC_TERMINAL_ID` (seen live in this session).
- The Mac's Rex app adds the VPS with Add Remote Host `ssh://` over Tailscale, as the request says; the README says so without quoting Rex's docs.

## Impl notes
- W1.2: `loadSettings` drops hand-set `ORQ_SESSION_HOST` / `ORQ_AGENT` before it looks for the file, because without a file they would otherwise still reach config (AC5).
- W2.1: the session helper `packages/cli/src/session-choice.ts` is listed in biome.json as a program entry that may import adapters, because it picks the adapters from the choice; a bad `--host` / `--agent` fails in the CLI parser (`'tmux' is not allowed for --host; allowed: herdr, rex`), before a task is made.
- W3.1: a task without a record resumed without a flag gets no SESSION file; a flag writes both host and agent of the resulting choice, because the record must name both.
