---
id: T-0100
status: passed
round: 1
---

# Verify: orq keeps tasks and worktrees in ./.orq and starts sessions in the current directory

## Round 1

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, no output |
| `bunx biome ci .` | pass | "Checked 107 files. No fixes applied." |
| `bun test --timeout 60000` | pass | 195 pass, 0 fail, 540 expect() calls, 20 files (257 s), at commit a0ab309; the e2e file added after passes alone (3 pass) |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1, AC2 | VERIFIED | `test/root-folder.test.ts` "AC1, AC2 …": STATE and worktree under `D/.orq`, fake hc `run` has `--cwd D`. `evidence/V1-V3-test-run.txt` |
| V2 | AC3 | VERIFIED | `test/root-folder.test.ts` "AC3 …": status lists T-0100 in D, none in E; `--html` writes `D/.orq/status.html`. `evidence/V1-V3-test-run.txt` |
| V3 | AC4 | VERIFIED | `test/root-folder.test.ts` "AC4 …": ORQ_HOME / ORQ_HOME_REPO folders stay empty; `home` key fails and is named. `evidence/V1-V3-test-run.txt` |
| V4 | AC5 | VERIFIED | grep of README, docs/, GLOSSARY.md, verify-cli skill, testing.md, `orq --help`, `orq status --help`: no match. `evidence/V4-grep.txt` |

### Review (reviewer)
**Hypotheses:** (1) a path still reads ORQ_HOME / `~/.orq` / the home repo; (2) resume opens or trusts another folder; (3) B3–B5 tests missing or weak; (4) docs still name the home repo. None confirmed.

**Prior findings:** none (round 1).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| - | - | No findings at confidence 75 or above | - | - | - |

The reviewer's own full run at the 5000 ms default, alongside another run, had 24 failures it saw as timeouts; the gate run above (60 s timeout, `.orqestrai/testing.md`) is green.

### Outcome
passed

Root causes: none

## For the PR body
- Tests still name the variable for `<folder>/.orq` `orqHome` (naming only).
- `packages/core/src/config/config.ts:21`, a comment unchanged from main, still says "a home repo's shared skills" as an example for `add_dirs`.
