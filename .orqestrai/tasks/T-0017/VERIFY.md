---
id: T-0017
status: passed
round: 1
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

## For the PR body
- R1: the unknown-project test (B6) asserts too loosely that the known projects are named.
- If writing STATE fails after the worktree is made, the worktree and branch stay (folder removed); outside AC8.
- V3: the live redraw was seen, the 2 s interval not timed.
- The hc failure-path tests in `test/herdr.test.ts` take over 5 s on a busy machine; run with `--timeout 60000` (`.orqestrai/testing.md`).
