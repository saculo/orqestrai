---
id: T-0017
---

# Research: how orq creates, starts and shows tasks today

Questions were asked without the request, so the findings describe the code as it is.

## Task ids are global, max+1 in orq-server's SQLite, inside a transaction

**Question:** How does `orq new` assign a task id, per project or global, and what stops two concurrent runs from getting the same id?

`orq new` reaches the TaskStore only through orq-server (HTTP on `<data>/orq.sock`). The store takes `max(id)+1` over the whole `tasks` table and inserts in one transaction, so ids are global across projects and sources (CLI and GitHub trigger). The branch is fixed at creation: `orq/<id>-<slug>`, slug = first 40 chars of the title. `orq new` makes no branch, worktree or session; `orq start` does.

**Evidence:**
- `packages/cli/src/task.ts:37-54`: `addTask` → `db.create`, `db.putFiles` (REQUEST.md).
- `packages/core/src/tasks/adapters/sqlite/store.ts:46-56`: `SELECT coalesce(max(...),0)+1`, `INSERT`, under `sql.withTransaction` (checked).
- `packages/core/src/tasks/domain.ts:70-77`: `taskId` pads to 4 digits; `slugify`.
- `packages/cli/src/with-state.ts:7`, `packages/core/src/tasks/client.ts:1-4`: the CLI never opens the state file.

**Tests:** `test/backlog.test.ts`, `test/orq.test.ts`, `test/remote.test.ts`.

## `orq start` fetches the base and adds a worktree under `~/.orqestrai/worktrees`

**Question:** How does `orq start` create a task's branch and worktree?

Base branch: `base_branch` in the project's `.orqestrai/config.toml`, else `origin/HEAD`, else `main`. With an origin it runs `git fetch origin <base>` and `git worktree add -b <branch> <path> origin/<base>`. The path is `<data>/worktrees/<checkout dir name>/<id>-<slug>`. It writes `.orqestrai/tasks/<id>/REQUEST.md` into the worktree. On a failure after the claim it un-starts the task and sets BLOCKED.

**Evidence:**
- `packages/cli/src/task.ts:57-110`: `checkoutOf`, `makeWorktree`, `startTask`.
- `packages/cli/src/git.ts:145-162`: `baseBranch`, `addWorktree`, `fetchBase`.

**Tests:** `test/backlog.test.ts`, `test/orq.test.ts`, `test/herdr.test.ts`.

## A task session is an hc terminal in the project's Herdr space, running `claude` in the worktree

**Question:** How is a task session opened (SessionHost, Harness, trust)? Is there an agy adapter?

`openSession` pre-trusts the worktree in `~/.claude.json` (ADR 0001), then `hc run --bg --outlive-parent --name orq-t-nnnn --label herdr.space=<label> --cwd <worktree> -- <argv>`. The label is copied from a live terminal already in the project's space (`herdr_session` or the repo dir name); with none, it fails `SpaceNotOpen` and the task is BLOCKED ("open it in the Herdr app, then orq resume"). The command is `env ORQ_TASK ORQ_WORKTREE ORQ_BASE ORQ_DATA claude --model <m> [--add-dir=…] "/orq:task <id>"`, optionally prefixed by the sandbox. No agy code, setting or env var exists; `docs/spikes/agy.md` is documentation-only (agy never run), and leaves open whether `agy -i` expands a slash command.

**Evidence:**
- `packages/core/src/sessions/session.ts:9-16`: `openSession`.
- `packages/core/src/sessions/adapters/claude-code/harness.ts:95-109`: the command (checked).
- `packages/core/src/sessions/adapters/hc/hc.ts:213, 235-240, 277-323`: name, `SpaceNotOpen`, label lookup, `hc run`, "start by hand" fallback.
- `packages/core/src/sessions/adapters/claude-code/trust.ts:175-198`: trust/untrust.

**Tests:** `test/herdr.test.ts`, `test/plugin.test.ts`.

## Config: a per-project file with two keys, a per-user settings file, no project registry

**Question:** What configuration exists, and is there a registry of projects by name?

Project `.orqestrai/config.toml`: `base_branch`, `herdr_session`. User settings `${ORQ_CONFIG:-~/.config/orqestrai/config.toml}`: `server`, `sandbox`, `model`, `data`, `hc`, `add_dirs`, `[github] repos` (owner/name → checkout path), mapped to `ORQ_*` env; unknown keys are an error. No registry of projects by name.

**Evidence:**
- `packages/cli/src/git.ts:122-139`: project config schema.
- `packages/core/src/config/settings.ts:36-104`, `packages/core/src/config/config.ts:6-31`.

**Tests:** `test/config.test.ts`, `test/init.test.ts`.

## Task state is a SQLite row; six statuses; steps fixed to the feature playbook

**Question:** What is a task's state, where is it stored, who writes and reads it?

Fields: id, repo, title, branch, worktree (null until started), step, status, type (playbook), source, timestamps; the note is the detail of the latest `<step>: <status>` event. Statuses: TODO, IN PROGRESS, WAITING FOR ME, BLOCKED, DROPPED, MERGED. Steps are a fixed CHECK list: triage, plan, impl, verify, learn, ship. Writers: new, start, set-state, clean, the server (trigger). Readers: ls, show, resume, dashboard.

**Evidence:**
- `packages/core/src/tasks/domain.ts:7-35`.
- `packages/core/src/tasks/adapters/sqlite/migrations/0001_init.ts:67-81`, `0004_backlog.ts:113-128`.
- `packages/core/src/tasks/adapters/sqlite/store.ts:88-95, 162-172`.

**Tests:** `test/orq.test.ts`, `test/clean.test.ts`, `test/dashboard.test.ts`.

## `orq ls` is plain lines by id; the dashboard puts "Needs you" first and polls every 5 s

**Question:** How do `orq ls` and the dashboard show tasks?

`orq ls`: one line per task (id, step, status, title, updated), ordered by id, all tasks, not live. Dashboard (React, served by orq-server): "Needs you" (WAITING FOR ME and BLOCKED, BLOCKED first, longest waiting first), then a board by step; finished tasks shown 3 days; project filter; polls `/board` every 5 s.

**Evidence:**
- `packages/cli/src/cli.ts:137-144`; `store.ts:139` (`ORDER BY id`).
- `packages/server/src/dashboard/board.ts:7-58`, `hooks.ts:64-119`, `components/App.tsx:186-215`.

**Tests:** `test/dashboard.test.ts`, `test/dashboard-view.test.ts`.

## No TUI library; the CLI uses `effect/cli`; nothing lives in `~/.orq`

**Question:** Is there a TUI or live terminal view, which CLI framework, and which per-user paths does orq use?

No TUI dependency and no redrawing view. Commands are `effect/cli`. Per-user paths: `~/.orqestrai` (state.db, orq.sock, worktrees/, archive/), `~/.config/orqestrai/config.toml`, `~/.claude.json`. `~/.orq` does not exist.

**Evidence:**
- `packages/cli/src/cli.ts:15, 166-176`; package.json files.
- `packages/core/src/config/config.ts:7-31`; `packages/cli/src/clean.ts:346-351`.

**Tests:** CLI tests spawn the real `orq` and an orq-server per test (`test/orq.ts:44-58`, `test/server.ts:9-43`). A full `bun test` took ~10 min on the shared 1-CPU machine with timeouts at the default 5 s (`.orqestrai/testing.md` says re-run with `--timeout 60000`).

## Open

- Whether the SQLite transaction is deferred or immediate (concurrent `new`); moot if the new launcher does not use it.
- agy's behavior is unproven on a machine (spike only).
