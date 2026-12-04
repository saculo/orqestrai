---
id: T-0016
status: approved
---

# A research playbook: answer a question with proven evidence and a recommendation, in one report

**Category:** feature

**Triage check:** Feature: not found. Looked for a second playbook or a "question-only" task
kind in `plugin/skills/workflow/`, `DESIGN.md`, `README.md`, `domain.ts` (`TaskType`) and the
tests; only `playbook-feature` exists. The nearest thing is T-0005, which ran the feature
playbook and skipped plan, impl, verify and learn by a brief decision. Out-of-scope match:
none (`.orqestrai/out-of-scope/`, archive of T-0001).

**Current behavior:** A task that only answers a question (a spike, docs research, a live
check) runs the feature playbook. Triage writes `RESEARCH.md` and `BRIEF.md`; the brief must
decide by hand to skip plan, impl, verify and learn; ship expects `VERIFY.md` and `LEARN.md`
and fills those PR sections with "skipped". Evidence style is up to each task: T-0005's
report cites docs quotes and issue numbers, some taken from search snippets. The agy report
sits in `docs/spikes/agy.md`, and backlog tasks T-0012 to T-0015 point there.

**Desired behavior:**
- A **research task** answers a question with evidence and a recommendation, and changes no
  product code (spikes, docs research, live checks). `orq:task` chooses the research playbook
  for it; the feature playbook stays the default.
- Its steps: one round of scope questions, whose approval is the task's only gate; gather
  evidence; write the report; open a PR with only the report (and the task files).
- Every claim says how it was proven: a docs link, a re-runnable command with its output, or
  `file:line`. A claim that cannot be proven stays in the table marked "not proven", with
  why, and the recommendation never rests on it alone (Q4).
- The result lands in `docs/research/<topic>.md`: the answer, the evidence table, the
  recommendation. The intermediate records land in `.orqestrai/tasks/<id>/` as `.md` task
  files: the scope answers and the gate, the PR body, and long command outputs the report
  cites. No `RESEARCH.md`, `SPEC.md`, `VERIFY.md` or `LEARN.md` (Q9).
- `orq set-request <id> "<request>"` replaces a backlog task's request: its title, its stored
  `REQUEST.md`, and its branch name, since no branch exists yet. For a started task it refuses
  and says to edit `REQUEST.md` in the task's worktree (Q7, Q8).

**Who sees it:**
- The user, when a research task starts: a shorter run with one gate, and a PR that holds a
  readable report instead of "skipped" sections.
- Readers of `docs/research/`, later; the agents of T-0012 to T-0015, when those start.
- `orq` users: a new `set-request` subcommand in `orq --help`.

**Scope:**
- A research playbook skill in the orq plugin, chosen by `orq:task` for tasks that answer a
  question and change no product code.
- Research as a glossary term (_Avoid_: spike, investigation).
- `docs/spikes/agy.md` moved to `docs/research/agy.md`; T-0012 to T-0015 point to the new path.
- An orq command that changes a task's request (Q5), used for T-0012 to T-0015.

**Out of scope:**
- Changing the feature playbook's steps.
- Checks in orq code that a task's files match its playbook (today it is skill prose only).
- Changing a started task's request, or its existing branch.
- Rewriting T-0005's task files or the content of the agy report (only its path moves).

**Open decisions:**
- none

**Decisions:**
- Q1 Proceed as a feature: yes, with the scope above.
- Q4 A claim that cannot be proven: stays in the evidence table marked "not proven", with why; the recommendation never rests on it alone.
- Q5 Fixing T-0012 to T-0015: a new orq command that changes a task's request, with a name that says what it does; used to fix the four tasks. (Q2 was unclear.)
- Q6 (Q3 again): "a research task is still a task, so it should land in /tasks/ as some .MD artifact" - read in Q9.
- Q7 The command's name: `orq set-request <id> "<request>"`.
- Q8 Which tasks: backlog tasks only; replaces the title, the stored REQUEST.md and the future branch name; a started task is refused with a pointer to its worktree's REQUEST.md.
- Q9 Where the research lands: intermediate artifacts in `.orqestrai/tasks/<id>/` as `.md`; the whole result in `docs/research/<topic>.md`.
- Q10 Approve BRIEF.md: yes.

**Assumptions:**
- The report is reviewed at the PR; there is no gate on it in the session (the request makes
  scope the only gate).
- The intermediate task files are the scope file with its gate (BRIEF.md or a research-specific
  one: plan decides), PR.md, and long command outputs under the task folder.
- T-0005's own task files keep naming `docs/spikes/agy.md`: they record what happened then.
- `DESIGN.md`, `README.md` and the plugin description, which say "one playbook now, feature",
  are updated to name both playbooks.
