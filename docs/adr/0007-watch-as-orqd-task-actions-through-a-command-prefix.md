# 7. Watch runs as `orqd`; task actions run through a command prefix

**Status:** accepted (T-0102). Builds on ADR 0002 and ADR 0005.

## Context
`orq watch` now acts as the GitHub App "orqestrai". It holds a private key. Task sessions run
as the task user, and a session must not read that key. Task files, worktrees and sessions
need one owner.

## Decision
- Watch runs as the OS user `orqd` (no login shell). `orqd` owns the key (mode 0600) and
  watch's own state in `./.orq/watch/` of its working folder.
- Every task action (`orq new`, `orq send`, `orq status`) runs as the task user through the
  setting `[watch] orq`, e.g. `sudo -u orq -D /home/orq/Projects/home /home/orq/.local/bin/orq`.
  One sudoers line allows it: `orqd ALL=(orq) NOPASSWD: /home/orq/.local/bin/orq`, with
  `Defaults:orqd runcwd=/home/orq/Projects/home` (sudo 1.9.3 or newer for `-D`).
- Watch removes `ORQ_GITHUB_APP_KEY`, `GH_TOKEN` and `GITHUB_TOKEN` from the child's environment.
- Sessions keep the user's own `gh` login. They never get an App token.
- `[github] repos` maps a repo to a project name of `[projects]` in the task user's settings,
  not to a checkout path.

## Rejected
- Shared group permissions on the task files: fragile (git ownership checks, umask, mixed owners).
- Watch as the task user, asking an `orqd` token service: a second daemon, and sessions could ask it too.

## Consequences
- Two OS users and one sudoers line to set up (README). The machine setup lives in dotfiles.
- The task user's `orq` is the only door to tasks; watch needs no access to task files.
- A bad prefix or a missing sudoers line shows as a failed command reply on GitHub.
