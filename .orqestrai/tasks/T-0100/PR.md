<!-- Task T-0100. Written by ship from the task files in .orqestrai/tasks/T-0100/. -->

## What and why
orq had two fixed places built in: it wrote tasks and worktrees to `ORQ_HOME` (else `~/.orq`)
and started every session in a configured home repo (`home` / `ORQ_HOME_REPO`). Now orq does
not know where it runs: its root is `./.orq` in the current directory, and the task session
starts there. How to work (projects, which repo to `--add-dir`) is knowledge of the folder orq
runs in, not of orq.

## Acceptance criteria
- [x] **AC1** `orq new` in folder D writes STATE at `D/.orq/tasks/T-NNNN/STATE` and the worktree at `D/.orq/worktrees/<project>/T-NNNN-<slug>`. V1 `VERIFIED`: `test/root-folder.test.ts`.
- [x] **AC2** The session of `orq new` / `orq resume` starts in D, and the harness trusts D. V1 `VERIFIED`: fake hc `run` has `--cwd D`; resume and trust asserted in `test/resume.test.ts`, `test/herdr.test.ts`.
- [x] **AC3** `orq status` in D lists D's tasks only; `--html` writes `D/.orq/status.html`. V2 `VERIFIED`: `test/root-folder.test.ts`.
- [x] **AC4** `ORQ_HOME` and `ORQ_HOME_REPO` have no effect; a `home` settings key fails and is named. V3 `VERIFIED`: `test/root-folder.test.ts`.
- [x] **AC5** Docs, help text and the verify-cli skill no longer name a home repo, `~/.orq` or `ORQ_HOME`. V4 `VERIFIED`: empty grep, `evidence/V4-grep.txt`.

## For you to check
None.

## Verify
Rounds: 1. Quality gate: types pass, lint pass, tests pass (195, `--timeout 60000`; the e2e file 3 pass). Branch is on the latest main, unchanged since that run.
Review: no findings at confidence 75 or above.

## Open findings (not blocking)
- Tests still name the variable for `<folder>/.orq` `orqHome` (naming only).
- `packages/core/src/config/config.ts:21`: a comment unchanged from main still says "a home repo's shared skills" as an example for `add_dirs`.

## Learn
- **L1** Run one full test suite at a time: two at once push many tests past 5000 ms. `.orqestrai/testing.md`.

## Decisions
- Root is `process.cwd()` as it is, not the git top level; no override and no settings key.
- `ORQ_HOME`, `ORQ_HOME_REPO` and the `home` key are removed; an old `home` key hits the existing unknown-key error.
- Task numbers stay as now (per `.orq/tasks`); per-project numbers are out of scope.
- ADR 0005 is reworded where it named the home repo and `~/.orq`, plus a T-0100 line; ADR 0001 status line and ADR 0006 path updated.

## Risk
Low: a path change in three commands and two settings removed; no migration (`~/.orq` has no
tasks). Blast radius: orq run from another folder sees no tasks; a settings file with `home`
fails until the line is removed.
