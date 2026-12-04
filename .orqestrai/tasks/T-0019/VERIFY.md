---
id: T-0019
status: passed
round: 1
---

# Verify: Rex as a second session host for orq new, resume and clean

## Round 1

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` (types) | pass | `tsc --noEmit`, no output |
| `bunx biome ci .` (lint, format) | pass | "Checked 100 files … No fixes applied." |
| `bun test --timeout 60000` | pass | 146 pass, 0 fail (before verify); with the verifier's e2e file 148 pass, 0 fail, 16 files (`evidence/V3-bun-test.txt`) |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1 | VERIFIED | `test/rex-host.test.ts` "AC1: …": rex log has `window new -s p T-0100 --cwd <home> --focus=false -- env ORQ_TASK=… ORQ_STATE=… claude …`, no `new` (session listed), stdout "started T-0100" (`evidence/V1-V2-rex-host.txt`) |
| V2 | AC3 | VERIFIED | `test/rex-host.test.ts` "AC3: …": no `window new`, stdout "already running" (`evidence/V1-V2-rex-host.txt`) |
| V3 | AC2, AC4-AC8 | VERIFIED | whole suite 148 pass, 0 fail, incl. rex, herdr, config, new tests (`evidence/V3-bun-test.txt`) |
| V4 | AC9 | VERIFIED | followed the README section on a temp HOME: `ls --json`, `new meal-prep --cwd <home>/Projects/home`, `window new -s meal-prep T-0100 …`; stdout "started T-0100 in Rex session meal-prep" (`evidence/V4-run.txt`) |
| V5 | AC1-AC4 | manual | the user, at the PR, on a real Rex (Mac and VPS) |

### Review (reviewer)
**Hypotheses:** a missing rex is an error, not the hand command (not confirmed); exit 4 is handled only on `ls` (partly: R2); "already running" matches a window in any session (not confirmed); `host` or `session` changes the Herdr path (not confirmed).

**Prior findings:** none.

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R1 | Standards | On `orq clean`, an unreachable Rex server gives "start the task by hand:" with an empty command | 85 | no | packages/core/src/sessions/adapters/rex/rex.ts:79 |
| R2 | Spec | `rex new` exiting 4 gives the generic "cannot create Rex session" error, not the not-reachable message with the hand command (AC5) | 80 | no | packages/core/src/sessions/adapters/rex/rex.ts:54 |

Reviewer note: B11 (`orq clean`) hit bun's default 5 s timeout on a machine at load ~10.8; it passes with `--timeout 60000` (V3), as `.orqestrai/testing.md` says.

### Outcome
passed

Root causes: none.

## For the PR body
- R1: on `orq clean`, an unreachable Rex server prints an empty hand command.
- R2: exit 4 from `rex new` (creating a missing session) is a generic error, not the not-reachable message.
- The `rex ls --json` shape, `--cwd` and "no close command" are guesses (Q8); V5 on a real Rex checks them.
