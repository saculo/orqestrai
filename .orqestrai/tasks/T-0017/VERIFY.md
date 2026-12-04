---
id: T-0017
status: passed
round: 2
---

# Verify: a small orq — `orq new` with no server, `orq status`

## Round 1

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, exit 0 |
| `bunx biome ci .` | pass | exit 0, after the verifier's e2e test was fixed for lint (5 non-null assertions, format); first run failed only on that file |
| `bun test --timeout 60000` | pass | `134 pass, 0 fail, Ran 134 tests across 14 files [185.88s]`; the e2e file again after its lint fix: 4 pass |

Changed files with no `## Checks` above them: none (the root `AGENTS.md` covers all).

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1, AC3, AC4 | VERIFIED | `test/verify-t0017.test.ts` (AC1 AC3 AC4): STATE with the 8 keys and the request, worktree `worktrees/proj/T-NNNN-add-x` on `orq/T-NNNN-add-x` at the commit pushed after the last fetch, fake hc ran `claude --model opus --add-dir=<worktree> /orq:feature T-NNNN` with cwd = home repo, `ORQ_TASK`, `ORQ_STATE`; home repo trusted. `evidence/V1-hc-log.txt` |
| V2 | AC9, AC11 | VERIFIED | e2e (AC9 AC11): BLOCKED, WAITING FOR ME, TODO, and a folder with no STATE as a row; `--html` prints its path, same rows and order. `evidence/V2-status.txt`, `evidence/V2-status.html` (checked: the order is right) |
| V3 | AC10 | VERIFIED | driven under `script` (a pty): TODO drawn, STATE edited to BLOCKED, a later frame shows BLOCKED "changed-live", `q` exits 0. The 2 s interval was not timed precisely. `evidence/V3-status.typescript` |
| V4 | AC12, AC13, AC14 | VERIFIED | e2e (AC12 AC13 AC14): `orq start`/`orq watch` are unknown subcommands; `--help` lists `new` and `status`; `docs/state.md` and the verify-cli skill exist |

### Review (reviewer)
**Hypotheses:** (1) the number claim is not atomic — not confirmed (mkdir per folder, EEXIST → next; B1); (2) a failure after the claim leaves a folder — not confirmed (B8), but a STATE write failure after the worktree would leave the worktree and branch (outside AC8); (3) the sort or 3-day filter is wrong — not confirmed (B9); (4) a trust edit drops keys or trusts the wrong path — not confirmed (B4, B5).

**Prior findings:** none (round 1).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R1 | Standards | The B6 test checks the error contains `"a"` and `"b"`, which almost any text does; it should assert the list (`known projects: a, b`). | 80 | no | `test/new.test.ts:121-122` |

### Outcome
passed

Root causes: none.

## Round 2

PR #42 feedback: a review comment and two CI failures.

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, exit 0 |
| `bunx biome ci .` | pass | exit 0 |
| `bun test --timeout 60000` | pass | `135 pass, 0 fail, Ran 135 tests across 14 files` |
| Opengrep (CI's pinned v1.30.2 and rules, same flags) | pass | run locally over packages, test, bin, .github: exit 0 (failed in CI before the fix) |

### Items
| Item | Cause | Fix | Evidence |
|------|-------|-----|----------|
| Review: e2e test named after the task id | `test/verify-t0017.test.ts`, `describe("T-0017")` | renamed to `test/launch-and-status.test.ts`, "launching a task and seeing it in orq status"; verify-cli skill says so | commit c3adf40, f0ed3d0 |
| CI: AC1/AC3/AC4 e2e push rejected | bare origin made without `-b main`; CI's git defaults to master, the clone had no branch | bare origin and clone on `main`; verify-cli skill fixed | 4 pass with `init.defaultBranch=master` forced |
| CI: Opengrep on `status-view.ts` | hand-made HTML escape, CSS template literal, HTML template literals | `Bun.escapeHTML`, no template literals, row class from a closed set | `test/status.test.ts` 5 pass incl. escaping; local Opengrep exit 0 |

Checks V1–V4: re-run with the renamed e2e file, 4 pass.

### Outcome
passed

Root causes: review:naming:test/verify-t0017.test.ts; check:V1:test setup git default branch; quality:opengrep:packages/core/src/tasks/status-view.ts:23. None repeated.

## For the PR body
- R1: the unknown-project test (B6) asserts too loosely that the known projects are named.
- If writing STATE fails after the worktree is made, the worktree and branch stay (folder removed); outside AC8.
- V3: the live redraw was seen, the 2 s interval not timed.
- The hc failure-path tests in `test/herdr.test.ts` take over 5 s on a busy machine; run with `--timeout 60000` (`.orqestrai/testing.md`).
