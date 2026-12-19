---
id: T-0102
---

# Research: orq watch, GitHub access, sessions

Questions were asked without the request, so the findings describe the code as it is.

## orq watch polls labelled issues with `gh` every 60 s and starts each one once

**Question:** How does `orq watch` work today, end to end?

A foreground loop. Every `ORQ_WATCH_INTERVAL` seconds (default 60), for each repo in
`[github] repos` and each label an automation names, it runs `gh issue list --label <l>
--state open`. A full list each cycle, no ETag or `since`. Each new issue becomes a task
through `newTask` (playbook fixed to `feature`), is written to the ledger
`.orq/watch/started` (`<url> <id>`), gets the comment "orqestrai started the task T-NNNN."
and its session is opened. The ledger and that comment keep an issue from starting twice.
Errors per issue and per repo are logged; the loop goes on.

**Evidence:**
- `packages/cli/src/watch.ts:21-23`: interval, default 60.
- `packages/cli/src/watch.ts:87-108`: `startIssue` (ledger, comment check, `newTask`, comment, `openSession`).
- `packages/cli/src/watch.ts:111-120`: `pollRepo`, one `gh issue list` per label.
- `packages/cli/src/watch.ts:58-84`: the ledger and the comment marker.

**Tests:** `test/watch.test.ts` W1-W4, with a fake `gh` and a fake rex.

## All GitHub calls go through the `gh` CLI and the machine's `gh` login

**Question:** How does orq talk to GitHub, and with whose credentials?

`watch.ts` and `pr.ts` run `gh`. `orq trigger github` posts to orq-server, not to GitHub.
There is no code for GitHub Apps, JWTs, installation tokens, ETag / If-None-Match or rate
limits. README: "`gh` needs Issues read and write."

**Evidence:**
- `packages/cli/src/watch.ts:36-43`: `run("gh", args)`.
- `packages/cli/src/pr.ts:19`: `gh pr view`.
- `packages/cli/src/trigger.ts:35`: `fetch` to orq-server's trigger port.

**Tests:** `test/watch.test.ts`, `test/trigger.test.ts`.

## orq watch runs as the user who runs `orq new`, outside the sandbox

**Question:** How is `orq watch` configured and deployed?

Settings file `~/.config/orqestrai/config.toml` (`[github] repos`, `[projects]`);
automations in `.orqestrai/automations/*.md` of each checkout. README suggests a systemd
user unit in the home repo (`orq watch --host rex`). No separate OS user is described.
The ADRs 0002/0003 still describe watch as an SSE client of `/starts`; DESIGN.md says
polling replaced it.

**Evidence:**
- `packages/core/src/config/settings.ts:24,57-63,77`.
- README "GitHub issues (optional)" section.

## No issue or PR is linked to a task in STATE; a PR maps to a task only by its branch name

**Question:** Given an issue or PR, can the code find its task?

STATE holds no issue or PR field. Issue → task: only the watch ledger and the issue
comment, keyed by URL. PR → task: the branch is `orq/<id>-<slug>`, but no code parses it.
The SQLite TaskStore (orq-server) has `gh-issue` / `gh-pr` links, but `orq new`,
`orq watch` and `orq status` do not use it.

**Evidence:**
- `packages/cli/src/new.ts:59-67,118`: STATE fields, branch name.
- `packages/core/src/tasks/adapters/sqlite/store.ts:75-85`: `addFromIssue` (server only).

## Anyone who can add the label starts a task; no author check exists

**Question:** Whose label or issue does orq trust?

Only listed repos are watched. No author or `author_association` is read. The issue text
goes into the request. "The label is the review."

**Evidence:**
- `packages/cli/src/watch.ts:117`: JSON fields `number,title,body,url` only.

**Tests:** none for an author check.

## orq resume restarts a session only when the host does not list it

**Question:** How does `orq resume` work?

`resumeTask` reads STATE and SESSION, then `openSession`. The host (hc: terminal
`orq-t-nnnn`; Rex: window `T-NNNN` in the project's Rex session) leaves a listed session
as it is, else starts it. hc needs the project's Herdr space open (else `SpaceNotOpen`);
Rex creates its session. `resumeTask` is an Effect function other CLI code can call.

**Evidence:**
- `packages/cli/src/resume.ts:16-41`.
- `packages/core/src/sessions/adapters/hc/hc.ts:105-179`, `rex/rex.ts:272-304`.

**Tests:** `test/resume.test.ts`, `test/rex-host.test.ts`, `test/herdr.test.ts`.

## orq cannot send text into a running session today, but hc and rex can

**Question:** Can orq type a message into a running task session?

The `SessionHost` port has only `open` and `close`. The first prompt is the harness
argv's last word, `/orq:<playbook> <id>`. Checked by hand: `hc send <t> <text>` ("paste
text and press enter") and `rex send` ("Send input to a terminal") exist.

**Evidence:**
- `packages/core/src/sessions/host.ts:43-51`.
- `packages/core/src/sessions/adapters/claude-code/harness.ts:15-25`.
- `hc --help`, `rex --help` on this machine.

**Tests:** none.

## A session runs as the OS user that ran orq; the guard is not a security boundary

**Question:** What keeps secrets out of a session's reach?

orq sets no OS user: hc/rex sessions run as the user of the hc/rex server. The sandbox is a
command prefix (`ORQ_SANDBOX`, e.g. `fence --`); its rules live in dotfiles. The guard
hook's G2 blocks secret-looking paths, but its header says it stops mistakes only.
An OS user `orqd` (uid 1001, no login shell) exists on this machine; its home is not
readable by `orq`.

**Evidence:**
- `packages/core/src/sessions/adapters/sandbox-prefix/sandbox.ts:10-14`.
- `packages/cli/src/guard/decide.ts:3-10,36-40`.
- `id orqd` on this machine.

## Open

- How the orqd account is set up (systemd unit, key path, group access to orq's files and
  the hc/rex socket) is not in this repo; it would be in dotfiles.
- Whether a session whose terminal is listed but whose agent exited counts as running.
