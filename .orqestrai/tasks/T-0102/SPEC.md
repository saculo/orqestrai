---
id: T-0102
status: approved
risk: medium
---

# orq watch acts as the orqestrai GitHub App and takes commands from comments

## Open decisions

## Decisions
- Q16 The orqd split: `orq watch` runs as `orqd`, holds the key and does all GitHub calls itself. Each task action (new task, send, status) runs as the user through a command prefix from the settings (e.g. `sudo -u orq`), allowed by one sudoers line for `orq` only. Sessions run as the user and cannot read the key.
- Q17 What the session gets: only the `@orqestrai` comment's text, its author and the PR link. A skill in the session reads all PR comments itself (fix + reply, decline + reply, ask only when unclear). `orq send <id> "<text>"` is the mechanism that puts the line into the session as the user; not a user-facing feature. Changes BRIEF Q11 and Q14.
- Q18 Keep the 15 s look with ETag, for `@orqestrai` comments only; review again after use.
- Q19 The review-comments skill is a separate task in orq-skills, not this one.
- Q20 Seams: `orq watch` against a fake GitHub API and fake rex; `orq send` with fake hc/rex; `orq status <id> --json`.
- Q21 SPEC approved.
- Q22 V4 becomes manual: the user checks a real paste at the PR (verify round 1 could not reach hc or a Claude login).

## Acceptance criteria
- **AC1** `orq watch` signs in as the GitHub App from the App id and key file in its
  settings, and every GitHub call it makes uses an installation token: its comments come
  from `orqestrai[bot]`. A missing or unreadable key, or a bad App id, stops `orq watch` at
  start with a message that names the setting.
- **AC2** `orq watch` looks every 15 s (`ORQ_WATCH_INTERVAL`) and sends the last ETag with
  each GET; a `304` causes no other call.
- **AC3** A labelled issue still starts its task once (automation files read from the repo
  on GitHub), and the "started" comment comes from the bot.
- **AC4** `@orqestrai start [text]` from a collaborator on an issue with no task starts one:
  the first automation's template (a plain title, body and URL template when the repo has
  none), the free text added after it, playbook `feature`. The bot replies with the id. On an
  issue that has a task, the bot replies with its id and status, and nothing starts.
- **AC5** `@orqestrai <text>` from a collaborator on a task's PR (conversation or inline
  comment) reaches that task's session as one message: the text, the author and the PR link.
  A session that is not running is resumed first. The bot replies that it sent it.
- **AC6** `@orqestrai status` on a task's PR, or on an issue that has a task, gets a reply
  with the task's step, status and note.
- **AC7** Errors are replies, and nothing is sent: a MERGED or DROPPED task; a send or resume
  that fails (with the reason); no task here (pointing to `@orqestrai start` on an issue).
- **AC8** A comment from an author without write access to the repo, or from a bot, gets no
  action and no reply. A comment that does not start with `@orqestrai` is never acted on.
- **AC9** Each command is handled once, also after a restart of `orq watch`. Commands written
  while it was stopped are handled when it starts again; on its first run it starts from now.
- **AC10** README and DESIGN.md say how to create the App (permissions), where the key goes,
  and how to run `orq watch` as `orqd` (unit, sudoers line, settings) so that no task session
  can read the key.

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| App sign-in (JWT → installation token) | integration | the contract with GitHub and its failures are the work |
| `orq watch` look (labels, comments, ETag, cursor) | integration | order, duplicates and restarts against GitHub |
| `@orqestrai start` | integration | GitHub → `orq new` as the user → reply; partial failure (task made, reply fails) |
| `@orqestrai <text>` | integration | GitHub → `orq send` → hc/Rex → reply |
| `@orqestrai status` | transformation | reads STATE, shapes a reply; the reply is the only effect |
| `orq send <id> <text>` | integration | resume, then the session host's paste |
| `orq status <id> --json` | transformation | reads one STATE |

No resource contention: one `orq watch` per machine handles comments in order; task ids
already come from `orq new`'s claim.

## Seams
- `orq watch` as a process, against a fake GitHub API (a local HTTP server named by
  `ORQ_GITHUB_API`), a test App key, the fake rex, and the task command set to the test's
  `orq`. Tests here catch the whole command flow (AC1-AC9). The existing `test/watch.test.ts`
  seam, with the fake `gh` replaced.
- `orq send <id> "<text>"` as a process, with the fake hc and the fake rex.
- `orq status <id> --json` as a process.

## Behaviors
- **B1 (AC1)** Watch posts with an installation token got from a JWT signed by the key.
  Given a fake GitHub that checks the JWT with the test public key. When a labelled issue
  appears. Then the token request carried a valid RS256 JWT with the App id, and the comment
  request carried `token <installation token>`.
  Level: integration. Seam: `orq watch`. Pattern: none.
- **B2 (AC1)** A missing key file stops watch. Given settings with a key path that does not
  exist. When `orq watch` starts. Then it exits non-zero and the message names `app_key`.
  Level: integration. Seam: `orq watch`. Pattern: none.
- **B3 (AC2)** A `304` does nothing more. Given a fake GitHub that answers `304` when the ETag
  matches. When two looks pass with no change. Then the second look's GETs carry
  `If-None-Match` and no POST is made.
  Level: integration. Seam: `orq watch`. Pattern: long-running process, poll the fake's log.
- **B4 (AC3)** A labelled issue starts its task once with a bot comment. Given an automation
  file in the fake repo and an open issue with its label. When watch looks three times. Then
  one task exists (`orq status`), one session window opened, one "started" comment posted.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B5 (AC4)** `@orqestrai start fix it fast` makes a task with the free text. Given an issue
  with no task and a collaborator's comment. When watch looks. Then a task exists whose
  request has the rendered template and "fix it fast", and the bot replied with its id.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B6 (AC4)** `start` on an issue that has a task starts nothing. Given an issue already
  started. When a second `@orqestrai start` comes. Then no new task, and the reply names the
  task and its status.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B7 (AC4)** No automation in the repo: the plain template is used. Given a repo with no
  automation files. When `@orqestrai start` comes. Then the request has the title, body and
  URL. Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B8 (AC5)** A PR comment reaches the task's session. Given a task, its PR on branch
  `orq/T-NNNN-…`, and its session running in the fake rex. When a collaborator writes
  `@orqestrai review comments` (conversation) and another as an inline comment. Then the fake
  rex got two sends to the task's window with the text, author and PR link, and the bot
  replied twice (the inline one in its thread).
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B9 (AC6)** `status` replies with step, status and note. Given a task whose STATE says
  step `plan`, `WAITING FOR ME`, note "Spec ready". When `@orqestrai status` comes on its PR
  and on its issue. Then both replies hold those three values.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B10 (AC7)** A finished task gets a reply, not a send. Given a task with status `MERGED`.
  When `@orqestrai fix x` comes on its PR. Then no send, and the reply says it is merged.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B11 (AC7)** No task here. Given a PR whose branch is not a task's, and a plain issue.
  When `@orqestrai do x` comes on each. Then each gets one reply that points to
  `@orqestrai start`. Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B12 (AC8)** Non-collaborators and bots are ignored. Given comments from a user with
  `read` permission, from `coderabbitai[bot]`, and a collaborator's comment without
  `@orqestrai`. When watch looks. Then no task, no send, no reply.
  Level: integration. Seam: `orq watch`. Pattern: long-running process.
- **B13 (AC9)** A restart neither repeats nor loses. Given watch handled a command and was
  stopped, and a new command was written while it was stopped. When watch starts again. Then
  the new command is handled and the old one is not. And on a first run with an old
  `@orqestrai status` comment, no reply.
  Level: integration. Seam: `orq watch`. Pattern: long-running process, restart.
- **B14 (AC5, AC7)** `orq send` resumes, then pastes. Given a task whose session is not
  running (fake hc / fake rex list nothing). When `orq send T-0100 "hello"`. Then the session
  is opened, then the text is sent and submitted (hc: `send orq-t-0100 hello`; rex: `send` to
  the task's window, then `send-key enter`). For a MERGED task it exits non-zero and sends
  nothing. Level: integration. Seam: `orq send`. Pattern: none.
- **B15 (AC6)** `orq status <id> --json` gives one task's step, status and note, also for a
  MERGED task older than 3 days; an unknown id exits non-zero.
  Level: integration. Seam: `orq status`. Pattern: none.

## Design
- Watch runs task actions as `<task command> new|send|status …`, where the task command is
  the `[watch] orq` setting (default `orq`; on the machine
  `sudo -u orq -D /home/orq/Projects/home /home/orq/.local/bin/orq`), because orqd cannot
  enter the user's home and must not own task files (Q16). Watch no longer calls `newTask` or
  `openSession` in process.
- Watch's own state (ledger of started issues, per-repo cursors and ETags) lives in `./.orq/watch/`
  of the folder watch runs in (orqd's home), because orqd owns it and sessions never need it.
- `[github] repos` maps a repo to its **project name** (was: a checkout path), because watch
  now passes `--project` to `orq new` and cannot read the user's checkouts. Automation files
  are read from the repo on GitHub (default branch, Contents API), for the same reason.
- New settings: `[github] app_id`, `[github] app_key` (a path), `[watch] orq`. `ORQ_GITHUB_API`
  (default `https://api.github.com`) is the test seam.
- GitHub calls with `fetch`, the JWT signed with `node:crypto` (RS256): no new dependency.
  One installation token per repo, kept until 5 minutes before it expires.
- The look, per repo: open issues per automation label, issue comments
  (`/issues/comments`, both issues and PR conversation) and PR review comments
  (`/pulls/comments`), each `since` the cursor, sorted by creation, with `If-None-Match`.
  Comment ids already handled are skipped (the `since` window can repeat one).
- A command is a comment whose body starts with `@orqestrai` (case-insensitive). First word
  `start` or `status`, else the whole rest is text. Write access =
  `/collaborators/{login}/permission` is admin, maintain or write. Logins ending in `[bot]` are
  skipped before that call.
- A PR's task: the head branch `orq/T-NNNN-…`. An issue's task: the ledger, else the bot's
  "orqestrai started the task T-NNNN" comment on it.
- The message `orq send` types: `@<login> on <PR url>: <text>`.
- Inline comments get their reply in the thread (`/pulls/{n}/comments/{id}/replies`); others
  as an issue comment.
- `SessionHost` gets `send(id, text)`: hc `send orq-t-nnnn <text>`; Rex `send -s <session> -w
  <window> <text>` then `send-key enter`.
- `orq status` gets an optional `<id>` and `--json` for one task.
- The old `gh`-based paths in `watch.ts` are removed. The ledger format stays (`<url> <id>`).

## Tasks
### Wave 1
- **W1.1** `orq status <id> --json`. Touches: `packages/cli/src/status.ts`,
  `test/status.test.ts`. Serves: AC6. Tests: B15.
- **W1.2** `SessionHost.send` in hc and Rex, and `orq send`. Touches:
  `packages/core/src/sessions/host.ts`, `adapters/hc/hc.ts`, `adapters/rex/rex.ts`,
  `packages/cli/src/send.ts` (new), `packages/cli/src/cli.ts`, `test/send.test.ts` (new),
  `test/fake-rex.ts`. Serves: AC5, AC7. Tests: B14.

### Wave 2
- **W2.1** The App client and the new watch for labels: settings keys, JWT and installation
  token, ETag GETs, automations from GitHub, task actions through `[watch] orq`, state in
  `./.orq/watch/`. Touches: `packages/cli/src/github.ts` (new), `packages/cli/src/watch.ts`,
  `packages/cli/src/automations.ts`, `packages/core/src/config/settings.ts`,
  `packages/core/src/config/config.ts`, `test/watch.test.ts`, `test/fake-github.ts` (new),
  `test/config.test.ts`. Serves: AC1, AC2, AC3. Tests: B1, B2, B3, B4.

### Wave 3
- **W3.1** Comment commands: cursor, permission check, `start`, `<text>`, `status`, replies.
  Touches: `packages/cli/src/commands.ts` (new), `packages/cli/src/watch.ts`,
  `test/watch-commands.test.ts` (new), `test/fake-github.ts`. Serves: AC4-AC9.
  Tests: B5-B13.
- **W3.2** Docs: README (App setup, orqd, sudoers, settings), DESIGN.md (watch section,
  command table: `orq send`, `orq status <id>`), GLOSSARY (Watch, Bot command), ADR 0007 (watch
  as orqd, task actions through a command prefix). Touches: `README.md`, `DESIGN.md`,
  `GLOSSARY.md`, `docs/adr/0007-*.md`. Serves: AC10. Tests: none (V5).

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1-AC3 | cli | e2e | Run `orq watch` against a fake GitHub with a test App key; add a labelled issue; see one task, one window, one bot comment; restart with no key and see the error | e2e test |
| V2 | AC4-AC9 | cli | e2e | Against the fake GitHub, post each command as a collaborator, a reader and a bot; see the tasks, sends and replies; restart watch and see no repeats | e2e test |
| V3 | AC5, AC7 | cli | e2e | `orq send` to a stopped and to a merged task with the fake hc and fake rex; see resume then send, or the refusal | e2e test |
| V4 | AC5 | cli | manual | (Q22: manual, the agents have no live hc core or Claude login) In a real hc terminal and a real Rex window running Claude Code, `orq send` a line while it works and while it is idle; see the line arrive as the next message. A fake cannot show how Claude Code takes a paste | transcript, screen capture (`hc read`) |
| V5 | AC10 | docs | manual | The user follows the README on the machine: App, key, orqd unit, sudoers, `@orqestrai status` on a real PR. Needs the real key and root, which no agent has | the user, at the PR |

## Risk
medium: a new outside integration (App auth, polling, replies) and a security boundary (the
key, a sudo rule). Blast radius: `orq watch` (rewritten) and the `[github] repos` meaning
change; `orq status` and the session hosts gain additions only; `orq new` and `orq resume`
are unchanged. Priority: it is the requested feature and it unblocks the review-comments
skill in orq-skills.

## Assumptions
- The App has Issues, Pull requests and Contents read (Issues and Pull requests write for
  replies) and Metadata read, and is installed on each watched repo.
- A paste into a Claude Code session that is working is queued as its next message (V4
  proves it).
- `sudo -D` is allowed for orqd in sudoers (`runcwd`), sudo ≥ 1.9.3 (the machine has 1.9.15).
- The review-comments skill (orq-skills, separate task) will read the PR's comments with the
  session's `gh`.

## Impl notes
- W2.1: ETags are kept in memory, only the ledger is on disk; after a restart the ledger and the "started" comment check stop a second task, because an ETag lost on restart costs one full GET only.
- W2.1: an issue list's ETag is kept only when every issue in it started well, so a failed start is retried and not hidden behind a 304.
- W2.1: the child `orq` reads its own settings file (the user's, on the machine), and watch strips `ORQ_GITHUB_APP_KEY`, `GH_TOKEN` and `GITHUB_TOKEN` from the child env, because the key path lives only in orqd's settings.
- W2.1: `packages/cli/src/github.ts` is allowed the `fetch` global in biome.json, as `trigger.ts` is.
- W3.1: `start` on a PR starts nothing; the reply says a task starts from an issue, because only an issue has a request to render.
- W3.1: `@orqestrai <text>` on an issue that has a task replies with its status line, because only a PR's comments go to the session.
- W3.1: a bare `@orqestrai` is ignored with no reply.
- W3.1: a command whose handling fails is retried at the next look (the cursor waits) up to 3 looks, then gets "orqestrai could not handle this command: <reason>" and counts as handled, so one bad comment never blocks the later ones.
- W3.1: the first-run cursor is "now" in whole seconds (GitHub's precision); a comment in that same second can count as new.
- W3.1: shared code moved to `issue-task.ts` (ledger, the child `orq` runner, an issue's task) and `comment-feed.ts` (cursor files, comment lists), to avoid an import cycle and keep modules near 150 lines.
