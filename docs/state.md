# STATE

Every task has one STATE file: `./.orq/tasks/T-NNNN/STATE`, in the folder orq runs in. It is the
contract between `orq` and the playbooks. `orq new` writes it once. The playbooks write every
change after. `orq status` reads it.

```
project: orqestrai
task: T-0019
playbook: feature
step: new
status: TODO
note:
worktree: /work/.orq/worktrees/orqestrai/T-0019-add-dark-mode
branch: orq/T-0019-add-dark-mode

Add a dark mode ...
```

## Format

- One `key: value` per line, up to the first blank line. The rest of the file is the request,
  as the user gave it.
- Keys: `project`, `task`, `playbook`, `step`, `status`, `note`, `worktree`, `branch`. All but
  `note` must be there. Unknown keys are allowed and ignored.
- `status` is one of `TODO`, `IN PROGRESS`, `WAITING FOR ME`, `BLOCKED`, `DROPPED`, `MERGED`.
- `playbook` and `step` are free text. `orq new` writes step `new` and status `TODO`.
- `note` is one line (empty at first): what happened, or the question the task waits on.
- The branch is `orq/T-NNNN-<slug>`. The worktree is
  `./.orq/worktrees/<project>/T-NNNN-<slug>`.

A file that does not follow this is unreadable: `orq status` shows the reason instead of the row.

## Task numbers

The number is the highest folder in `./.orq/tasks` plus one, and at least `T-0100`. `orq new`
makes the folder with a plain `mkdir`. When the folder exists (another launch took the number),
it takes the next number. The code is `packages/core/src/tasks/state.ts`.
