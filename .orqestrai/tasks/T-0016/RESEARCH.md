---
id: T-0016
---

# Research: playbooks, step files, task records and docs

Questions were asked without the request, so the findings describe the code as it is.

## A playbook is a skill; orq only records its name

**Question:** How does a task get its playbook, and is the set of names fixed or validated?

`orq:task` reads `type` from `orq show`; when it is null it compares `REQUEST.md` with the
descriptions of the `playbook-*` skills and records the choice with `--playbook`. Code checks
only the name's format, never against a list. `feature` is the only playbook skill.

**Evidence:**
- `packages/core/src/domain.ts:14-16`: `TaskType` is a string with a pattern; "The skills define them (playbook-<name>); orq only records the name."
- `plugin/skills/workflow/task/SKILL.md:35-45`: the playbooks are the plugin's `playbook-*` skills.
- `plugin/skills/workflow/playbook-feature/SKILL.md`: steps triage, plan, impl, verify, learn, ship; "also the playbook when no other one fits".
- `DESIGN.md:40-51`, `README.md:3-4,95`, `plugin/.claude-plugin/plugin.json:4`: "one playbook now, feature".

**Tests:** `test/orq.test.ts:217-236` (name format only; uses `bugfix`, which has no skill).

## Steps talk only through task files; ship's inputs are prose, not checked

**Question:** How do the step skills depend on each other's files, and what does ship require?

Each step skill names its input and output files and marks state with a `status:` line.
Ship's input is "the task files, with `VERIFY.md` `passed` and `LEARN.md` `applied`" and it
builds the PR body from `BRIEF.md`, `SPEC.md`, `VERIFY.md` and `LEARN.md`. Neither the CLI,
the guard nor ship checks that these files exist.

**Evidence:**
- `plugin/skills/workflow/ship/SKILL.md:7-8`: the input line.
- `plugin/skills/workflow/ship/SKILL.md:44-60`: the PR body sections and their source files.
- `packages/cli/src/guard/decide.ts:1-9`: guard rules G1-G4 only; no step or task-file rule.
- `packages/cli/src/files.ts:26`: missing task files are skipped silently in the sync.

**Tests:** none for ship's inputs.

## The artifact templates are a fixed list in code

**Question:** How does `orq create-artifact` work?

Six templates (`BRIEF`, `RESEARCH`, `SPEC`, `VERIFY`, `LEARN`, `PR`), built into the binary;
an unknown name is rejected; an existing file is not overwritten.

**Evidence:**
- `packages/core/src/domain.ts:18`: `TEMPLATES`.
- `packages/cli/templates/*.md`, `packages/cli/src/templates.ts:4-11`.
- `packages/cli/src/cli.ts:153-161`: the command.

**Tests:** `test/orq.test.ts:238-262`.

## Skills are found by folder; a test checks names and `orq:` references

**Question:** How are plugin skills registered, and are there tests?

`plugin.json` lists three skill folders; every `*/SKILL.md` inside is a skill. A test checks
that each skill's `name` matches its folder, that every `orq:<name>` mention names a real
skill, and that the plugin version equals the CLI's.

**Evidence:**
- `plugin/.claude-plugin/plugin.json`: `skills: ["./skills/workflow/", ...]`, version 0.10.0.
- `test/plugin.test.ts`.

**Tests:** `test/plugin.test.ts`.

## The guard does not limit what a step writes inside the worktree

**Question:** What does the guard allow for writes under `docs/` and `.orqestrai/tasks/`?

Any write inside the worktree is allowed in every step (G3 blocks only writes outside it).

**Evidence:**
- `packages/cli/src/guard/decide.ts:89-93`.

**Tests:** `test/guard.test.ts` (no `docs/` cases).

## A task's title and request cannot be changed after `orq new`

**Question:** Where is a task's title/request stored, and can it be changed for a backlog task?

The title is `tasks.title`; the request is a stored `REQUEST.md` copy in `task_files`.
No CLI command or API endpoint updates either; `orq start` writes `REQUEST.md` into the
worktree from the stored copy. The database is on orq-server (Postgres), not local.

**Evidence:**
- `packages/cli/src/task.ts:34-48`: `addTask` sets the title from the request and stores `REQUEST.md`.
- `packages/core/src/db.ts:118,127,150,158`: the only `UPDATE tasks` statements; none touches `title`.
- `packages/core/src/api.ts:11-68`: no title/request endpoint; `putFiles` (generic file sync) could overwrite `REQUEST.md` but not the title.
- `packages/cli/src/task.ts:96`: `orq start` writes `REQUEST.md` from `db.file(id, "REQUEST.md")`.
- `orq show T-0012` … `T-0015`: each title ends "See docs/spikes/agy.md (T-0005)."; T-0012 also says "Add the results to docs/spikes/agy.md".

**Tests:** `test/orq.test.ts`, `test/backlog.test.ts` (new, start).

## docs/ holds two ADRs and the agy spike report

**Question:** What is under `docs/`, what references it, and how is it written?

`docs/adr/0001-…`, `docs/adr/0002-…` (Context / Decision / Consequences) and
`docs/spikes/agy.md`: intro, Sources (citation shorthand), what orq uses today, a Results
table (`# | Feature | Works | How in agy | Proof`), a numbered Recommendation and the live
checks still to run. Its proofs are docs quotes, changelog sections and issue numbers; some
quotes come from search snippets because the docs site returned 403. Only T-0005's task
files name `docs/spikes/agy.md` in the repo; the backlog tasks name it in the database.

**Evidence:**
- `git ls-files docs`.
- `.orqestrai/tasks/T-0005/BRIEF.md:42`, `.orqestrai/tasks/T-0005/PR.md:5,14`.

**Tests:** none.

## T-0005, a research task, ran the feature playbook with four steps skipped

**Question:** Which steps did T-0005 run, and what did it leave empty?

Triage (`RESEARCH.md`, `BRIEF.md`) then ship (`PR.md`); brief decision Q6 skipped plan, impl,
verify and learn. Its `PR.md` fills the acceptance criteria, verify and learn sections with
"none / skipped, brief Q6".

**Evidence:**
- `.orqestrai/tasks/T-0005/BRIEF.md` (Decisions, Q6), `.orqestrai/tasks/T-0005/PR.md`.

**Tests:** none.

## Research, spike and playbook are not glossary terms

**Question:** What format does `GLOSSARY.md` use, and which of these terms are defined?

One bullet per term, `- **Term**: definition.`, some with `_Avoid_:`. None of playbook, step,
gate, spike or research is an entry; `DESIGN.md:40-51` defines playbook.

**Evidence:**
- `GLOSSARY.md:1-31`, `DESIGN.md:40-51`.

**Tests:** none.

## Open

- How to change the four backlog tasks' stored title and `REQUEST.md` without a command for it.
