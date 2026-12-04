---
id: T-0019
status: applied
---

# Learn: Rex as a second session host; the glossary's Herdr-only lines now cover Rex

<!-- status: draft | applied. Every proposal is already applied in the task branch; the
user accepts it by merging the PR, or asks to drop it. -->

## What happened
One verify round, passed, no root causes. Two non-blocking review findings (R1, R2) are both
the exit-4 path of rex handled on `ls` only (clean prints an empty hand command; `rex new`
exiting 4 gets the generic error); they go to the PR body. The Rex contract (`ls --json`
shape, `--cwd`, no close command) is a guess (SPEC Q8) until the user checks a real Rex at the
PR (V5). The task already taught the verify-cli skill and `.orqestrai/testing.md` the fake rex,
and added *Session host* and *Rex session* to the glossary, but left three glossary lines
saying Herdr only.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | glossary | *Herdr space* names `session` as the config key; *Project's space* says when a Rex session is open (listed by `rex ls --json`, created if missing); *Task session* also lives in the Rex window `T-NNNN` | SPEC AC1, AC2, AC6; SPEC decision "the port keeps its `space` field: the glossary's *project's space* now covers a Rex session" | `GLOSSARY.md` |

## Considered, not proposed
- An ADR for the Rex host or the `host` setting: a second adapter on an existing port (ADR
  0003), a reversible user setting; the guessed `ls --json` shape is isolated in one Schema.
  Not hard to reverse.
- An agent rule from R1/R2 (each rex call must map exit 4 the same way): one round, one task,
  not repeated. If V5 or a later round hits it again, make it a rule.
- Testing note for the B11 timeout under load: `.orqestrai/testing.md` already says to rerun
  with `--timeout 60000`.
- Verify-skill change: the task added section 4b (fake rex) itself and V4 followed it without
  trouble.
- Stale fact outside the knowledge files: `docs/state.md:36` still says task numbers are "at
  least `T-0019`" (now T-0100, AC8). It is product docs, not a learn file; left for the
  implementer or the PR.
