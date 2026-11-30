---
id: T-0016
status: failed
round: 1
---

# Verify: research playbook, research step, orq set-request

## Round 1

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, exit 0 |
| `bunx biome ci .` | pass | "Checked 85 files … No fixes applied." |
| `bun test --timeout 60000` | pass | 197 pass, 0 fail, 539 expect() calls [463.78s] |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC5 | VERIFIED (by the gate) | B1-B7 in the test run above; kind integration (impl), not a verifier check |
| V2 | AC6 | manual | for the user at the PR |
| V3 | AC7 | not run | the verifier was not started: the round already goes back to impl (R1), and V3's surface `repo` has no verify skill (decided at the end of round 2) |
| V4 | AC8 | manual | for the user after the deploy |

### Review (reviewer)
**Hypotheses:** migration 0005 could lose rows through cascades or drop indexes (not confirmed);
`setRequest` not atomic or drifting from `orq new` (not confirmed); the server path losing an
error (not confirmed); ship's research variant still requiring VERIFY/LEARN (not confirmed).

**Prior findings:** none (round 1).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R1 | Standards | The branch is based on fb7486e; main has since merged T-0006 (528e5d3), which deletes `db.ts`, `remote.ts`, `state.ts`, moves migrations, sqlite.ts, api.ts and domain.ts under `packages/core/src/tasks/` (TaskStore, client.ts) and adds CODING_STANDARDS.md. W1.1 and W1.2 do not apply to main as written. | 90 | yes | packages/core/src/db.ts:166 |
| R2 | Standards | B1's check for the "request" event (`/\brequest\b/`) always passes, because `orq show` already prints "title = New request". | 92 | no | test/set-request.test.ts:49 |
| R3 | Standards | B2/B4 do not check that the stored REQUEST.md and the events are unchanged after a refused call (AC2 "changes nothing"). | 75 | no | test/set-request.test.ts:58-69 |

### Outcome
back to impl: R1 (rebase onto main, W1.1 and W1.2 on the new TaskStore/client structure,
under CODING_STANDARDS.md). R2 and R3 are cheap and in the same test file: fixed in the same
round.

Root causes: review:base:packages/core/src/db.ts (the base branch moved under the task)

## For the PR body
- (none yet)
