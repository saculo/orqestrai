---
id: T-0016
status: applied
---

# Learn: one step list for all playbooks, the three meanings of "research", and two test notes

<!-- status: draft | applied. Every proposal is already applied in the task branch; the
user accepts it by merging the PR, or asks to drop it. -->

## What happened
Two verify rounds. Round 1 went back to impl: main had merged T-0006 (TaskStore port,
always a server) under the task, so W1.1 and W1.2 were redone on the new structure (R1);
the weak event assertion (R2) and the missing "changes nothing" checks (R3) were fixed in
the same round. Round 2 passed with two non-blocking findings (R4, R5) for the PR body.
The user chose a new `research` step in orq's one step list (Q11), which cost a `tasks`
table rebuild migration; V3 became manual because no verify skill drives the `repo`
surface (Q15). The test suite ran 464 s in round 1 and 1052 s in round 2.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | adr | All playbooks share one step list; a playbook's new step joins it and costs a `tasks` table rebuild migration; orq does not check steps against playbooks. | SPEC Q11, Design ("migration 0005 rebuilds `tasks`"), B7; `0005_research.ts` | `docs/adr/0004-one-step-list-for-all-playbooks.md` |
| L2 | glossary | The Research entry now tells the research task apart from the research step and from triage's `RESEARCH.md`, which a research task does not write. | BRIEF and AC6 ("No `RESEARCH.md`" for a research task); SPEC Q11 (the `research` step) | `GLOSSARY.md` |
| L3 | testing | `orq show` prints the title above the events: match the whole event line, not a word. | VERIFY round 1 R2 (`/\brequest\b/` always passed on "title = New request") | `.orqestrai/testing.md` |
| L4 | testing | The whole suite takes 8 to 18 minutes on the 1-CPU machine; run it in the background. | VERIFY round 1 gate (463.78 s), round 2 gate (1051.59 s) | `.orqestrai/testing.md` |

## Considered, not proposed
- The base branch moving under the task (R1): one round, caused by a large merge on main
  (T-0006); not a repeated root cause, and impl already handled it with a rebuild on main.
- A verify-repo skill for docs-only checks (V3): the user chose manual review at the PR
  (Q15); reading a short docs diff needs no app to drive.
- R5 (set-request racing `orq start`): a code finding left for the PR body, not a rule.
- Out-of-scope entries: no concept was rejected by the user; Q2 was unclear and re-asked
  as Q5, and the brief's out-of-scope list is scope, not rejections.
