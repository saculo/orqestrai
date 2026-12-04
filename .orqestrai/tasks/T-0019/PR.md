<!-- orqestrai T-0019. Written by ship from the task files in .orqestrai/tasks/T-0019/. -->

## What and why
Until now, `orq new`, `orq resume` and `orq clean` could only use herdr-core (`hc`). A new user
setting `host = "herdr" | "rex"` (default herdr) adds Rex as a second session host, on macOS and
on the Linux VPS (where the Mac app connects over SSH). With Rex, a task session is a window
`T-NNNN` in the project's Rex session. New task numbers now start at T-0100.

## Acceptance criteria
- [x] **AC1** With `host = "rex"`, `orq new` opens the window `T-NNNN` in the project's Rex session (`rex window new -s <session> T-NNNN --cwd <home repo> --focus=false -- <harness command>`). V1 `VERIFIED`: the rex log has the exact call with `env ORQ_TASK=… ORQ_STATE=… claude …`; stdout "started T-0100".
- [x] **AC2** A missing Rex session is created first (`rex new <session> --cwd <home repo>`). V3/V4 `VERIFIED`: integration test B1; V4's run logged `new meal-prep` before `window new`.
- [x] **AC3** A task window that is already open is left alone ("already running"). V2 `VERIFIED`: no `window new` in the log.
- [x] **AC4** `orq clean` with Rex leaves the window open and says so. V3 `VERIFIED`: integration test B11.
- [x] **AC5** rex exit 4 -> "Rex server not reachable" with the command to run by hand; no rex -> the hand command; other failures -> `orq: <what>: <rex's stderr>`. V3 `VERIFIED`: B2, B3, B4 (see the open findings for two other paths).
- [x] **AC6** The project key `session`, else `herdr_session`, else the folder name, for both hosts. V3 `VERIFIED`: B5, B6.
- [x] **AC7** Without `host`, herdr-core as before and no rex call; an unknown `host` is a settings error. V3 `VERIFIED`: B7, B8.
- [x] **AC8** New tasks start at T-0100. V3 `VERIFIED`: B12.
- [x] **AC9** README section "Rex (macOS and Linux)". V4 `VERIFIED`: followed on a temp HOME, `orq new` opened the window.

## For you to check
- [ ] **V5, a real Rex (AC1-AC4).** The Rex contract is a guess (no docs or rex here): the `rex ls --json` shape `{"sessions":[{"label","windows":[{"label"}]}]}`, `--cwd`, `--focus=false`, and that `-s` takes a session label.
  1. Install orq from this branch's checkout (`bun install`, link `bin/orq`) and set `host = "rex"` in `~/.config/orqestrai/config.toml`.
  2. On the Mac, in a Claude session inside a Rex terminal: `orq new --project <p> --playbook feature "try rex"`. The window `T-NNNN` opens, unfocused, in the project's Rex session (closed session: it gets created).
  3. Run `orq resume <id>` with the window open: "already running", no second window.
  4. Run `orq clean <id>`: the window is left open, and orq says so.
  5. Repeat step 2 on the VPS.
  If `rex ls --json` looks different, paste it: the fix is one Schema in `packages/core/src/sessions/adapters/rex/rex.ts`.

## Verify
Rounds: 1. Quality gate: types pass, lint pass, tests pass (148 pass, 0 fail).
Review: no blocking findings.

## Open findings (not blocking)
- R1: on `orq clean`, an unreachable Rex server prints an empty hand command.
- R2: exit 4 from `rex new` (creating a missing session) gives the generic "cannot create Rex session" error, not the not-reachable message.

## Learn
- **L1** The glossary entries *Herdr space*, *Project's space* and *Task session* now cover Rex: `GLOSSARY.md`.

## Decisions
- `host` is set per machine in the user settings file. `session` is set per project, and both hosts read it (`herdr_session` still works).
- A missing Rex session is created, not reported as an error (Herdr only fails because hc cannot create spaces).
- orq calls `rex` locally on both the Mac and the VPS; orq never uses SSH itself.
- The Rex adapter sits next to hc behind the existing SessionHost port (ADR 0003), and the CLI picks one from `host`.
- The dashboard's `hc attach` hint is unchanged; that is out of scope.

## Risk
Medium: the rex contract is a guess until V5. Blast radius: only `host = "rex"` users. Herdr users get today's path (B7), plus new ids from T-0100 and the optional `session` key.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
