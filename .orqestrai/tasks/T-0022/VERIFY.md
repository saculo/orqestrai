---
id: T-0022
status: passed
round: 1
---

# Verify: orq new picks the session host from the terminal; a task keeps its host and agent

## Round 1

### Quality gate
One component: the repository root (`AGENTS.md`, `## Checks`). Run on the code of `98d4d97`'s
parent (W3.1 commit; the e2e commit adds only a test file, which passed on its own).

| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, no output |
| `bunx biome ci .` | pass | `Checked 106 files … No fixes applied.` |
| `bun test --timeout 60000` | pass | `189 pass, 0 fail, 512 expect() calls, Ran 189 tests across 19 files [229.12s]` |
| `bun test --timeout 60000 test/session-host-choice.test.ts` | pass | 3 pass (verifier) |

Not configured: none.

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC2, AC7 | VERIFIED | `REX_BLOCK` set, `host = "herdr"`: line `host rex (Rex terminal), agent claude (default)`; fake rex got `window new -s proj T-0100`; fake hc never called. `evidence/V1-rex-terminal.txt`, e2e `test/session-host-choice.test.ts` |
| V2 | AC8 | VERIFIED | `orq resume T-0100` with `HC_TERMINAL_ID` set: `host rex (the task), agent claude (the task)`; rex got the window again, hc nothing. `evidence/V2-resume-task.txt` (checked) |
| V3 | AC1, AC3, AC4, AC6 | VERIFIED | `--host herdr --agent agy` from a Rex shell: `host herdr (--host), agent agy (--agent)`, hc ran the agy command, rex no calls; `--host tmux`: non-zero, `allowed: herdr, rex`, tasks folder unchanged. `evidence/V3-flags.txt`, `evidence/V3-bad-host.txt` |
| V4 | AC10 | manual | Q19: the user reads the README at the PR (no verify-docs skill) |
| V5 | AC2 | manual | at the PR, on the VPS with a real Rex terminal |

### Review (reviewer)
**Hypotheses:** (1) a hand-set `ORQ_SESSION_HOST`/`ORQ_AGENT` reaches config without a
settings file; (2) a bad `--host`/`--agent` is checked after the task is made; (3) resume with
a flag writes half a record; (4) resume's error paths call a host or need orq-server. None
confirmed (settings.ts:81-87, session-choice.ts:17-29, resume.ts:21-38).

**Prior findings:** none.

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R1 | Standards | `test/new-host.test.ts` and `test/resume.test.ts` repeat ~70 lines of the same fixture (fakes, settings, runner, beforeEach); a shared fixture module would stop drift | 80 | no | test/resume.test.ts:10-80 |
| R2 | Standards | Test SMELL: "the task folder keeps the host and the agent in SESSION" asserts the exact text of an internal file; the observable is the next `orq resume` (B8 covers it) | 75 | no | test/new-host.test.ts:175-180 |

The reviewer's own `bun test` (default 5000 ms timeout) had 5 timeouts in status/launch/set-state
tests, files this change does not touch; with `--timeout 60000` the suite is green (above), as
`.orqestrai/testing.md` says.

### Outcome
passed. V4 became manual (Q19, the user's choice); V4 and V5 wait for the user at the PR.

Root causes: none

## For the PR body
- R1: the fixtures of `test/new-host.test.ts` and `test/resume.test.ts` are duplicated; a shared module would help.
- R2: one test in `test/new-host.test.ts` asserts the SESSION file's text; the next resume is the observable.
- The Rex marker names (`REX_BLOCK`, `REX_SESSION`) come from a web search; V5 checks them on the VPS.
