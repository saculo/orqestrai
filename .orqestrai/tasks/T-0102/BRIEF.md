---
id: T-0102
status: approved
---

# orq watch acts as the orqestrai GitHub App and takes commands from comments

**Category:** feature

**Triage check:** Not found. Looked in `orq watch` (polls labelled issues with `gh`), the
`gh` calls in `pr.ts`, the session hosts (no send), the TaskStore links. No GitHub App,
token, ETag or comment-command code exists. Out-of-scope match: none.

**Current behavior:** `orq watch` polls each `[github] repos` repo every 60 s with the
machine's `gh` login, starts a task for each open issue that has an automation's label, and
comments "orqestrai started the task T-NNNN." as that user. It reads no comments. It cannot
reach a running session; nothing on GitHub can ask for a task's status. Anyone who can add
the label starts a task.

**Desired behavior:**
`orq watch` talks to GitHub as the orqestrai GitHub App (App ID 6300115) and every reply
it posts comes from `orqestrai[bot]`. It polls every 15 s with conditional requests (ETag),
so a command gets a reply in about 15 s. It acts only on comments that start with
`@orqestrai`, and only from the repo's collaborators; other authors' commands are ignored
with no reply.

- `@orqestrai start [text]` on an issue starts the issue's task, as the label does: the
  issue through the project's automation template (a plain title, body and URL template when
  there is none), playbook `feature`, plus the free text. If the issue already has a task,
  the bot replies with its id and status and starts nothing.
- `@orqestrai <text>` on a task's PR (a conversation comment or an inline review comment)
  sends that text, as written, with its author and the PR link, to the task's one session.
  A stopped session is resumed first. The bot acknowledges ("sent to T-NNNN's session").
  Watch reads and sends nothing else: review comments without `@orqestrai` (the user's,
  CodeRabbit's) stay on the PR. The usual flow: the user and CodeRabbit comment, then the
  user writes e.g. `@orqestrai review comments`, and a skill in the session reads all the
  PR's comments with its own `gh`, fixes or declines each with a reply, and asks the user
  only about unclear ones. That skill is a separate orq-skills task (Q19).
- `@orqestrai status` on a task's PR or on an issue that has a task replies with the task's
  step, status and note.
- Errors are replies: for a MERGED or DROPPED task, or a resume that fails, the bot says why
  and sends nothing. A command with no task to go to (a PR that is not a task's, or
  `@orqestrai <text>` on an issue) gets one reply that there is no task there, pointing to
  `@orqestrai start` on an issue.
- The label trigger stays; its "started" comment now comes from the bot too.

The App's private key stays out of task sessions' reach: `orq watch` runs as the OS user
`orqd`, and orq reads the key from a file path. Task sessions keep the user's `gh` login
(push, PR, their own replies) and never get an App token.

**Who sees it:** collaborators on the watched repos (bot replies on issues and PRs); the
task session (a new message arrives); the machine owner (sets up the App key and orqd).

**Scope:**
- `orq watch` authenticates as the GitHub App from a key file and posts as the bot.
- Polling every 15 s with ETag conditional requests, for labels and for comments.
- The three commands (`start`, `<text>`, `status`) from collaborators, with the replies above.
- Finding the task of an issue and of a PR.
- Sending text into a running task session (hc and Rex), resuming a stopped one first.
- README and DESIGN.md: the App setup and how to run `orq watch` as `orqd` (unit, key file,
  access to `.orq` and the hc/Rex server), so a task session cannot read the key.

**Out of scope:**
- A webhook (through Tailscale Funnel): a later option.
- The machine change itself (the orqd account, unit, key, permissions): done in dotfiles.
- Task sessions acting as the App; they keep the user's `gh`.
- Sending review comments that do not start with `@orqestrai`, the thread a comment answers, and batching comments.
- The skill that reads and answers all PR comments: a separate task in orq-skills (Q19).
- Review summary bodies as commands.
- Choosing a playbook in `@orqestrai start`.

**Open decisions:**

**Decisions:**
- Q1 Direction: feature, not built; proceed, scoped to the three commands, the App identity and 15 s ETag polling.
- Q2 Label trigger: stays next to `@orqestrai start`; its comment now comes from the bot.
- Q3 What `start` starts: the issue rendered through the project's automation template (a plain title, body and URL template when the repo has none), playbook `feature`. Any free text after `@orqestrai start` goes into the request too, so the commenter can add instructions.
- Q4 PR comments that count: conversation comments and inline review comments (with file and line); not review summary bodies. CodeRabbit check: its actionable findings are inline review comments, so a `@orqestrai` reply in a CodeRabbit thread is covered with the thread context (Q11).
- Q5 Who answers: the bot acknowledges at once ("sent to T-NNNN's session"); the session pushes the fix and replies through the user's `gh`, as today.
- Q6 Non-collaborators: their commands are ignored, no reply.
- Q7 orqd setup: orq reads the App key from a file path; the README documents the orqd setup (unit, key, access to `.orq` and the hc/Rex socket); the machine change is done in dotfiles, not in this task.
- Q8 `status`: works on a task's PR and on an issue that has a task.
- Q9 Finished or unreachable task: for a MERGED or DROPPED task, or a failed resume, the bot replies with the reason; nothing is sent.
- Q10 The session's own `gh`: sessions keep the user's `gh` login (push, PR, replies as the user); only `orq watch` acts as the App, so no App token is in a session.
- Q11 (changed in plan by Q17) Thread context: a `@orqestrai` reply in an inline thread also gives the session the comment it answers (e.g. CodeRabbit's), with file and line. It goes to the task's one existing session (resumed if stopped), never a new one.
- Q12 `start` on an issue that already has a task: the bot replies with that task's id and status; nothing new starts.
- Q13 No task to send to (a PR that is not a task's, or `@orqestrai <text>` on an issue): the bot replies once that there is no task there and points to `@orqestrai start` on an issue.
- Q14 (changed in plan by Q17) Many comments: no batching. Each `@orqestrai` comment is sent on its own, as written. Comments without `@orqestrai` are never sent; the user asks the session to go over all review comments (e.g. `@orqestrai fix all review comments`) and it reads them with its own `gh`.

- Plan Q17 (changes Q11 and Q14): watch sends only the `@orqestrai` comment's text, author and PR link, no thread context. The session's skill reads all PR comments itself and fixes, declines or asks per comment.
- Plan Q18: keep the 15 s look, for `@orqestrai` comments only.
- Plan Q19: the review-comments skill is a separate task in orq-skills.

**Assumptions:**
- `[github] repos` stays the allowlist of watched repos; the App is installed on each and has
  Issues and Pull requests read and write, and Metadata read.
- "Collaborator" means the author has write access to the repo (owner, member or
  collaborator).
- Pasting text into a busy Claude Code session queues it as the next message.
