---
id: T-0017
status: applied
---

# Learn: task state moved to STATE files and sessions to the home repo; the docs caught up

<!-- status: draft | applied. Every proposal is already applied in the task branch; the
user accepts it by merging the PR, or asks to drop it. -->

## What happened
Verification passed in one round with no root causes. Its only finding was one loose test
assertion (R1). The verifier's e2e file failed `biome ci` the first time (non-null
assertions) and was fixed in its own commit. The task changed two documented decisions
without saying so in the docs: `orq new`/`orq status` work with no server (against ADR 0003),
and sessions now run in the home repo, so orq trusts that folder and not the worktree
(against ADR 0001). The verify-cli skill was written in wave 1, before the code. It still said
T-0001, `--cwd <worktree>` and `orq resume`, but the task ended with T-0019, the home repo as
cwd and a hand command.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | adr | New ADR 0004: task state is a STATE file under `~/.orq` that orq only creates and the playbooks write; numbers from T-0019; the session runs in the home repo with `--add-dir`, and orq trusts the home repo. The status lines of ADR 0001 and 0003 point to it. | BRIEF Q1, Q3, Q8; SPEC Q11, Design (home repo cwd, trust); Assumptions (ids can repeat until T-0018) | `docs/adr/0004-task-state-is-a-state-file-orq-only-creates.md`, `docs/adr/0001-…md`, `docs/adr/0003-…md` |
| L2 | glossary | Task session runs in the home repo and is not only Claude; Harness trusts the home repo and includes agy; new terms Home repo (not `ORQ_HOME`; `ORQ_HOME_REPO`) and STATE; Start, Trigger and Watch no longer describe removed commands. | SPEC Q10 (start/watch removed), Impl notes W2.1 (`home` maps to `ORQ_HOME_REPO` because `ORQ_HOME` means `~/.orq`), Design | `GLOSSARY.md` |
| L3 | verify-skill | verify-cli: numbers start at T-0019; the `run` line's `--cwd` is the home repo, with `claude … --add-dir=<worktree>`; when the space is not open, orq prints a `cd <home repo> && …` command, not `orq resume`; `home` setting explained; run `bunx biome ci` on the e2e file. | VERIFY round 1 gate (biome failed on the verifier's file, commit b2d75ae); `evidence/V1-hc-log.txt` (T-0019, cwd = home); AC2, AC4, AC7 | `.claude/skills/verify-cli/SKILL.md` |
| L4 | testing | `orq new`/`orq status` tests need no orq-server: own `ORQ_HOME`, `ORQ_CONFIG` with `[projects]`, `HOME`, bare origin, fake hc; edit STATE the way a playbook does. The orq-server bullet now covers only the old commands. Also restored the file's final newline. | SPEC Q14 Seams; `test/new.test.ts`, `test/status.test.ts` | `.orqestrai/testing.md` |

## Considered, not proposed
- R1 (loose `"a"`/`"b"` assertion): it happened once and the reviewer caught it, so no rule.
- "Timeouts are not failures": the VERIFY PR note repeats it, but `.orqestrai/testing.md`
  already says so.
- A STATE write failing after the worktree leaves the worktree and branch behind: a
  follow-up for code, not a lesson.
- The verifier's e2e test copies evidence into the task folder from inside the test. It is
  odd, but it happened only once.
- The hc log in V1 shows `ORQ_TASK=T-0017` that the verifier's own session passed down to the
  fake hc. It did not change any result, so no rule.
