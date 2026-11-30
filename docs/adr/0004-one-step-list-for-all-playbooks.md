# 4. All playbooks share one step list; a playbook's new step is a migration

**Status:** accepted (T-0016)

## Context
A playbook is a skill, and orq records only its name (`tasks.type`). The steps are not
per playbook: `STEPS` in `packages/core/src/tasks/domain.ts` is one list, the `tasks.step`
CHECK repeats it, and the board shows one column per step. The research playbook needed a
step that the feature playbook does not have: gather evidence and write the report.

## Decision
- `research` joins the one step list, after triage (SPEC Q11, the user's choice). A research
  task runs triage -> research -> ship; a feature task never visits `research`.
- The step list stays one constant; the dashboard's copy is checked against it at compile
  time (`packages/server/src/dashboard/serverApi.ts`).
- The CHECK on `tasks.step` changes by a table rebuild migration (SQLite cannot alter a
  CHECK): `0005_research.ts`, the same way as `0004_backlog.ts`.

## Consequences
- The board has a research column for every project, empty when no research task runs; a
  feature task's skipped steps are not visible.
- Each new step a playbook needs costs a `tasks` table rebuild on the live state file and a
  test that an older state file keeps its tasks, events and files (T-0016's B7).
- orq still does not check that a task's steps match its playbook: the skills say which
  steps a playbook runs.
