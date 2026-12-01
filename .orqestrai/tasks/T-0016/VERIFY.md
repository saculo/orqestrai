---
id: T-0016
status: passed
round: 3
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

## Round 2

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, exit 0 |
| `bunx biome ci .` | pass | "Checked 93 files … No fixes applied." |
| `bun test --timeout 60000` | pass | 198 pass, 0 fail, 547 expect() calls [1051.59s], on 8c73042's code |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC5 | VERIFIED (by the gate) | B1-B7 in the test run above; kind integration (impl) |
| V2 | AC6 | manual | for the user at the PR |
| V3 | AC7 | manual | no verify-repo skill; made manual by Q15: the user reads the docs diff at the PR |
| V4 | AC8 | manual | for the user after the deploy |

### Review (reviewer)
**Hypotheses:** the not-started check bypassed or racing `orq start` (partly: R5); migration
0005 losing rows (not confirmed, B7); REQUEST.md front matter lost (not confirmed, B1); the
board's steps out of step (not confirmed, B6).

**Prior findings:** R1 fixed (branch on main, code on `tasks/`); R2 fixed
(test/set-request.test.ts:61 matches the event line); R3 fixed for B2 (events and stored
REQUEST.md unchanged), B4 checks title and events only.

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R4 | Standards | `setRequest`'s doc comment was inserted between `setType`'s doc comment and `setType`: two JSDoc blocks stacked, `setType` left without one. | 90 | no | packages/core/src/tasks/store.ts:35-39 |
| R5 | Standards | `startTask` reads `task.branch` before the `db.start` claim; a set-request in between leaves the git branch and worktree with the old name while the state has the new one. | 75 | no | packages/cli/src/task.ts:84-91 |

### Outcome
No failing items from the gate or the review. V3 is manual (Q15): the user checks it at the PR, with V2 and V4. Passed.

Root causes: none

## Round 3

After PR #41's comment (Q16, Q17): W3.1, the board by status.

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, exit 0 |
| `bunx biome ci .` | pass | "Checked 93 files … No fixes applied." |
| `bun test --timeout 60000` | pass | 198 pass, 0 fail, 547 expect() calls [583.54s], on f7bdf18's code |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC5, AC9 | VERIFIED (by the gate) | B1-B7 in the test run above; kind integration (impl) |
| V2 | AC6 | manual | for the user at the PR |
| V3 | AC7 | manual | Q15: the user reads the docs diff at the PR |
| V4 | AC8 | manual | for the user after the deploy |

### Review (reviewer)
**Hypotheses:** migration 0005 losing rows (not confirmed, B7); the status board putting a
backlog, BLOCKED or long-finished task in the wrong column (code right, test weak: R6);
`setRequest`'s not-started check outside the claim (not confirmed); AC4's client or server
path missing (not confirmed).

**Prior findings:** R4 and R5 still open (non-blocking, unchanged).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R4 | Standards | Still open: `setRequest`'s doc comment sits between `setType`'s and `setType`. | 90 | no | packages/core/src/tasks/store.ts:35-39 |
| R6 | Standards (test) | B6's name says "a not started task is in TODO", but no task in its fixture is unstarted; the backlog test only checks the unstarted task is in some column. | 85 | no | test/dashboard-view.test.ts:39,66 |
| R5 | Standards | Still open: `startTask` reads `task.branch` before the `db.start` claim. | 75 | no | packages/cli/src/task.ts:82-95 |

### Outcome
No failing items. Passed.

Root causes: none

## For the PR body
- R4: `setType`'s doc comment sits above `setRequest` in `tasks/store.ts` (cosmetic).
- R5: a `set-request` racing an `orq start` on the same backlog task can leave the branch name in the state different from the git branch (narrow: a person runs both at once).
- R6: the B6 test does not pin that an unstarted (backlog) task is in the TODO column; the code puts it there (`board.ts`, `status === "TODO"`).
