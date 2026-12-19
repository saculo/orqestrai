# 7. `orq watch` polls GitHub for labelled issues

**Status:** accepted (2026-12-19). Supersedes ADR 0002.

## Context
ADR 0002 sent a label through a GitHub Actions job: the job joined the tailnet, posted to a
trigger port of orq-server, and `orq watch` took the task from the server's `/starts` stream.
That needed a Tailscale OAuth client, a bearer token in two places, a reusable workflow and a
caller in every project, and orq-server reachable from CI. After ADR 0005 and T-0100 the tasks
live in `./.orq` of the folder orq runs in, which orq-server never sees, so nothing started the
tasks the trigger port added.

## Decision
- `orq watch` runs on the sessions' machine, outside the sandbox, and every 60 s
  (`ORQ_WATCH_INTERVAL`) asks GitHub with the machine's `gh` login for the open issues of each
  repo in `[github] repos` that carry a label an automation file names.
- Each new issue becomes a task as `orq new` makes it, in the folder `orq watch` runs in. It
  comments `orqestrai started the task T-NNNN.` on the issue; that comment and
  `.orq/watch/started` keep an issue from starting twice.
- No webhook: it would need a public endpoint or a relay. A start waits at most one interval.

## Consequences
- Nothing from GitHub reaches the machine; no port, no CI secret, no workflow in the project.
  The project commits only its automation file.
- `gh` on the sessions' machine needs Issues read and write on the watched repos.
- The label is still the review: anyone who can add it starts a task.
- The reusable workflow is gone. `orq trigger github`, orq-server's `--trigger-port`,
  `ORQ_TRIGGER_TOKEN` and `/starts` are unused and are to be removed.
