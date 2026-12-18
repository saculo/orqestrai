---
id: T-0100
status: applied
---

# Learn: orq's root is ./.orq of the folder it runs in

## What happened
One verify round, passed, no root causes, no review findings. The user decided in triage that
orq must not know where it runs: root `./.orq`, session cwd = current directory, `ORQ_HOME`,
`ORQ_HOME_REPO` and the `home` key removed (Q8, Q9, Q10). The task itself already updated
GLOSSARY, ADRs 0001/0005/0006, testing.md and the verify-cli skill. One surprise: the
reviewer's full test run at the 5000 ms default, run alongside another full run, had 24
timeout failures; the gate run with `--timeout 60000` was green.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | testing | Run one full suite at a time; two parallel runs push many tests past 5000 ms. | VERIFY round 1, Review note: 24 timeouts with a parallel run, gate green at 60 s | `.orqestrai/testing.md` (Run line) |

## Considered, not proposed
- New ADR for "root = folder orq runs in": the user asked for one line in ADR 0005, and the task added it.
- Glossary entry for "the folder orq runs in": the phrase is plain and already used the same way in Task session, Harness and STATE; the Home repo term was removed by the task.
- Out-of-scope notes for per-project task numbers and a `.gitignore` check: deferred or unanswered in triage (Q6, Q9), not rejected.
- verify-cli skill: the task already moved it to a temp cwd; the verifier drove it with no problem.
- Leftover `home repo` comment in `packages/core/src/config/config.ts:21` and `orqHome` test variable names: code, not a learning; listed in VERIFY "For the PR body".
