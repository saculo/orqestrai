# 5. Task state is a STATE file that orq only creates; sessions run from one folder

**Status:** accepted (T-0017). Replaces the "always a server" part of ADR 0003 for `orq new`
and `orq status`; changes which folder ADR 0001 trusts.

## Context
The playbooks (orq-skills) are the product and know nothing about orq. Task state lived only
in orq-server's SQLite, so starting or seeing a task needed a running server, and only a
plugin that called `orq set-state` could change it. The playbooks also run from one folder
(then a separate repo), not from a task's worktree.

Since T-0100 the task folders, the worktrees and the session's working directory are the
folder orq runs in (`./.orq`).

## Decision
- A task is the folder `.orq/tasks/T-NNNN/` with one plain-text `STATE` file
  (`docs/state.md`). `orq new` claims the number with an atomic `mkdir`, writes STATE once
  (step `new`, status `TODO`); the playbooks write every change after, including MERGED.
  `orq status` only reads. No server, no database for these commands.
- Numbers continue from the highest folder and start at T-0019, so they never repeat the
  ids orq-server gave.
- The task session's working directory is that one folder; the worktree is
  passed with `--add-dir`. orq pre-trusts that folder (Claude's `.claude.json`, agy's
  `trustedWorkspaces`), not the worktree, so nothing is untrusted per task.

## Consequences
- STATE's format is a contract with another repository: a key or status change needs both
  sides. Unknown keys are ignored so the playbooks can add some.
- orq cannot check or order changes to STATE; a broken file is shown as UNREADABLE by
  `orq status`, not repaired.
- Until T-0018, orq-server's tasks and `.orq/tasks` live side by side; a task added to the
  server after T-0017 could reuse an id.
- Tests of `orq new`/`orq status` need no orq-server: a temp folder is the whole state.
