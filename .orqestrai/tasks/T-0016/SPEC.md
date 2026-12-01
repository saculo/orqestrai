---
id: T-0016
status: approved
risk: medium
---

# A research playbook with its own `research` step, `orq set-request` for backlog tasks, and the agy report in docs/research

## Open decisions
- none

## Decisions
- Q11 A research task's steps: a new step `research` in orq's step list, after triage; a research task goes triage -> research -> ship; the board gets a research column after triage. (User: "go with a)".)
- Q12 T-0012 to T-0015: after merge and server deploy; the four `orq set-request` commands go in the PR under "For you to check".
- Q13 Seams: the `orq` command as a process (local state and through a test orq-server) and the dashboard's board function; the new skills through the existing plugin test.
- Q14 Approve SPEC.md: yes.
- Q15 V3 (no verify-repo skill): manual, the user reads the docs diff at the PR. (User: "yes".)
- Q16 (PR #41 comment, research column): the board should have status columns (TODO, IN PROGRESS, WAITING, DONE) common to all playbooks, with the playbook and step on each card, instead of one column per step.
- Q17 (when): b, the status board goes in this PR (W3.1).
- Decided by the agent (reversible), see Design:
  - `orq set-request` sets the title to the new request for every task, as `orq new` does
    (an issue task's title was the issue title; its origin link stays).
  - "Backlog" for the command means not started (no worktree), so a task whose start failed
    and was undone can be reworded too.
  - REQUEST.md keeps its `id` and `created` front matter; the body is the new request.
  - The research playbook is two new skills: `playbook-research` (the step table) and
    `research` (the evidence and report step); the scope round reuses `orq:grill`; ship
    learns a research variant of the PR body.
  - The dashboard's file tabs are unchanged: a research task still shows the always-shown
    SPEC/VERIFY tabs, empty (brief: no code checks that a task's files match its playbook).
  - CLI behaviors are proven by `bun test` integration tests that run the real `orq`, as in
    T-0003; no verify-cli skill exists, and none is added.

## Acceptance criteria
- **AC1** `orq set-request <id> "<request>"` on a backlog task replaces its title, its branch
  name (`orq/<id>-<slug of the request>`) and its stored REQUEST.md body (the `id` and
  `created` front matter stay); `orq start` then writes the new REQUEST.md; `orq show` lists a
  "request" event.
- **AC2** On a started task it fails, names the task's worktree REQUEST.md as the place to
  edit, and changes nothing.
- **AC3** On an unknown id it fails with "no task <id>".
- **AC4** AC1-AC3 hold the same when the CLI goes through orq-server (`ORQ_SERVER`).
- **AC5** `research` is a step: `orq set-state <id> research <status>` is accepted and
  `orq show` prints it; a state file from before this change keeps all its tasks.
- **AC9** (Q16) The board has one column per status group, the same for every playbook:
  TODO (status TODO, backlog included), IN PROGRESS, WAITING (WAITING FOR ME and BLOCKED),
  DONE (MERGED and DROPPED, while still shown). Each card shows its playbook and, once
  started, its step.
- **AC6** The orq plugin has a research playbook: triage (one round of scope questions,
  `BRIEF.md` approved is the only gate) -> research (evidence where each claim says how it was
  proven - docs link, re-runnable command with its output, or `file:line`; a claim without
  proof marked "not proven" with why, never the only support of the recommendation; the
  report at `docs/research/<topic>.md` with the answer, the evidence table and the
  recommendation; long outputs in the task folder) -> ship (a PR with the report and the task
  files, body from `BRIEF.md` and the report). No `RESEARCH.md`, `SPEC.md`, `VERIFY.md`,
  `LEARN.md`. Its description makes `orq:task` choose it for a question-only request, and
  feature stays the default.
- **AC7** The agy report is at `docs/research/agy.md` (`docs/spikes/` is gone); DESIGN.md,
  README.md and the plugin description name both playbooks, the research step and
  `orq set-request`; GLOSSARY.md defines Research (done in triage).
- **AC8** After the deploy, T-0012 to T-0015 name `docs/research/agy.md` (the user runs the
  four commands listed in the PR).

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| `orq set-request` / `POST /tasks/:id/request` | CRUD | one row and one stored file change in one transaction; the only rule is "not started", checked inside it (as `Db.start` does) |
| `orq set-state` with step `research` | CRUD | one more allowed value; a table rebuild migration for the CHECK |
| board columns | transformation & presentation | columns follow the status groups (AC9) |
| research playbook skills | (prose, no code) | instructions for the agent |

## Seams
- `orq` as a process (`test/orq.ts`), local state: AC1-AC3, AC5 (set-state, show, migration).
- `orq` with `ORQ_SERVER` against a test orq-server (`test/server.ts`, as `test/remote.test.ts`): AC4.
- The board function of the dashboard (`test/dashboard-view.test.ts`): AC9.
- `test/plugin.test.ts`, unchanged: the new skills' names and `orq:` links (AC6).

## Behaviors
- **B1 (AC1)** A backlog task gets a new request.
  Given `orq new "Old request"` in a test repo. When `orq set-request T-0001 "New request"`.
  Then `orq show T-0001` has title "New request", branch `orq/T-0001-new-request` and a
  "request" event; after `orq start T-0001`, the worktree's REQUEST.md has the original `id`
  and `created` lines and the body "New request".
  Level: integration. Seam: `orq` process. Pattern: none (fake hc as in `test/backlog.test.ts`).
- **B2 (AC2)** A started task keeps its request.
  Given a started task. When `orq set-request <id> "x"`. Then it exits non-zero, the error
  names `<worktree>/.orqestrai/tasks/<id>/REQUEST.md`, and `orq show` has the old title and branch.
  Level: integration. Seam: `orq` process. Pattern: none.
- **B3 (AC3)** When `orq set-request T-0099 "x"` with no such task. Then it exits non-zero
  with "no task T-0099".
  Level: integration. Seam: `orq` process. Pattern: none.
- **B4 (AC4)** Given `ORQ_SERVER` and `orq new "Old"`. When `orq set-request T-0001 "New"`.
  Then `orq show` (through the server) has the new title and branch; on a started task the
  same error as B2 comes back.
  Level: integration. Seam: `orq` with `ORQ_SERVER`. Pattern: none.
- **B5 (AC5)** Given a task. When `orq set-state T-0001 research "IN PROGRESS"`. Then
  `orq show` prints step `research`.
  Level: integration. Seam: `orq` process. Pattern: none.
- **B6 (AC9)** Given tasks in every status, one not started, and one finished long ago.
  When the board is built. Then the columns are TODO, IN PROGRESS, WAITING, DONE, each task
  is in its status's column (the backlog task in TODO), and the old finished task is in none.
  Level: unit. Seam: board function. Pattern: none.
  Level: unit. Seam: board function. Pattern: none.
- **B7 (AC5)** Given a state file at the schema before this change, holding tasks at several
  steps with events and files. When `orq ls` runs (migrations). Then every task, event and
  file is still there and `research` is accepted.
  Level: integration. Seam: `orq` process. Pattern: a state file built by the earlier
  migrations only.

## Design
- `Db.setRequest(id, request)` sits next to `setType`: the table and API mirror it one to one
  (api.ts, server.ts, remote.ts), because the Db service is the one interface for both state
  backends.
- The not-started check is `UPDATE ... WHERE id = ? AND worktree IS NULL RETURNING id` in the
  transaction, as `Db.start` does, so a start racing a set-request cannot split the copies.
- The title and slug come from the request as in `addTask`; REQUEST.md is rebuilt from the
  stored copy's front matter plus the new body.
- The step list stays one constant (`STEPS` in domain.ts); the dashboard's compile-time
  check keeps its copy in step with it; migration 0005 rebuilds `tasks` (SQLite cannot alter a
  CHECK), the same way as 0004.
- The research step skill owns the report's shape and the proof rule; the playbook skill is
  only the step table, like `playbook-feature`. Ship reads which playbook the task runs and,
  for research, writes What and why from `BRIEF.md` and Answer and Recommendation from the
  report, and leaves out acceptance criteria, verify and learn.

## Tasks
### Wave 1
- **W1.1** The `research` step: `STEPS`, migration 0005 and its line in sqlite.ts, the
  dashboard's `STEPS`. Touches: `packages/core/src/domain.ts`, `packages/core/src/migrations/`,
  `packages/core/src/sqlite.ts`, `packages/server/src/dashboard/serverApi.ts`,
  `test/orq.test.ts`, `test/dashboard-view.test.ts`. Serves: AC5. Tests: B5, B6, B7.
- **W1.2** `orq set-request`: `Db.setRequest`, the endpoint, the server handler, the remote
  client, the command. Touches: `packages/core/src/db.ts`, `packages/core/src/api.ts`,
  `packages/core/src/remote.ts`, `packages/server/src/server.ts`, `packages/cli/src/cli.ts`,
  `packages/cli/src/task.ts`, a new `test/set-request.test.ts`. Serves: AC1-AC4. Tests: B1-B4.
- **W1.3** The research playbook: new skills `playbook-research` and `research`; `orq:ship`'s
  research variant; `orq:task`'s line on choosing (feature the default). Touches:
  `plugin/skills/workflow/`. Serves: AC6. Tests: the existing plugin test.

### Wave 3 (round 3, PR #41 comment)
- **W3.1** The status board: `board.ts` builds the four status columns (the step columns
  and the dashboard's `STEPS` copy go: nothing else uses them); the card's tags show the
  step for a started task; DESIGN.md "a board by step" becomes by status; ADR 0004's
  consequence about a research column is corrected. Touches:
  `packages/server/src/dashboard/{board,serverApi}.ts`, `components/{TaskBoard,TaskTags}.tsx`,
  `test/dashboard-view.test.ts`, `DESIGN.md`, `docs/adr/0004-one-step-list-for-all-playbooks.md`.
  Serves: AC9. Tests: B6.

### Wave 2
- **W2.1** Docs: `git mv docs/spikes/agy.md docs/research/agy.md`; DESIGN.md, README.md and
  `plugin/.claude-plugin/plugin.json`'s description name both playbooks, the research step and
  `orq set-request`. Touches: `docs/`, `DESIGN.md`, `README.md`, `plugin/.claude-plugin/plugin.json`.
  Serves: AC7.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1-AC5, AC9 | cli, api, web | integration (impl) | B1-B7 run in `bun test` | the quality gate's test run |
| V2 | AC6 | plugin | manual | read `playbook-research` and `research`; the next research task (T-0012) is the real run | the user, at the PR: whether the steps read right is a person's call, and no agent here can run a whole task session |
| V3 | AC7 | repo | manual | `ls docs/research docs/spikes`; grep DESIGN.md, README.md and plugin.json for the research playbook, the step and `set-request` | the user, at the PR: no verify-repo skill, and the check is reading a short docs diff (Q15) |
| V4 | AC8 | api | manual | after the deploy, run the four `orq set-request` commands from the PR; `orq show T-0012` names `docs/research/agy.md` | the user: the deployed server does not have the command before the merge |

## Risk
medium: a table rebuild migration of `tasks` on the live state file, a new write endpoint on
orq-server, and a change to ship that every task's last step reads. Blast radius: the state
database (migration), `orq set-state` for every task, the PR body of research tasks. Priority:
T-0012 is a research task waiting for this playbook, and T-0012 to T-0015 point to a path that
moves.

## Assumptions
- Live state uses the SQLite schema in `packages/core/src/migrations/` (the server opens the
  state file, `state.ts`).
- The four new requests are each old request with `docs/spikes/agy.md` replaced by
  `docs/research/agy.md`.

## Impl notes
- Round 2 (verify R1): main merged T-0006 (ports and adapters, always a server) under this task. The branch was rebuilt on main; W1.1 and W1.2 are redone on the new structure, with the same ACs and behaviors: `Db` is now the `TaskStore` port (`packages/core/src/tasks/store.ts`), its SQLite adapter (`tasks/adapters/sqlite/store.ts`, migrations beside it), the client (`tasks/client.ts`), `tasks/api.ts`, `tasks/domain.ts`; shared rules go in `tasks/rules.ts`; code follows CODING_STANDARDS.md. The CLI always goes through orq-server now, so the "local state" seam is gone: B1-B3 already run through a server and B4 is the same path; the round-1 code is on branch `orq/T-0016-backup`.
- Round 3 (PR #41 comment, Q16/Q17): the board's columns become status groups (AC9, W3.1); B6 is rewritten for it, and AC5 no longer names a research column. The backlog, which had no column on a desktop, is in TODO.
