<!-- Task T-0102. Written by ship from the task files in .orqestrai/tasks/T-0102/. -->

## What and why
Before this PR, `orq watch` polled labelled issues every 60 s with the machine's `gh` login. It read no comments and could not reach a session.
Now it acts as the orqestrai GitHub App and posts as `orqestrai[bot]`. It looks every 15 s with ETags, and it takes `@orqestrai` commands from collaborators: `start [text]` on an issue, `<text>` on a task's PR (sent into the task's session), and `status`. It runs as `orqd`, so no task session can read the App's key.

## Acceptance criteria
- [x] **AC1** Watch signs in as the App (JWT, then an installation token per repo). A bad key or App id stops it and names the setting. V1 `VERIFIED`: every repo call carries the installation token; a missing key names `app_key`, and a rejected id names `app_id`.
- [x] **AC2** Watch looks every 15 s with ETags, and a `304` makes no other call. V1 `VERIFIED`: the later looks are only conditional GETs.
- [x] **AC3** A labelled issue starts its task once, and the bot comments. V1 `VERIFIED`: one task, one window, one bot comment.
- [x] **AC4** `@orqestrai start [text]` starts a task. On an issue that already has a task, the bot replies with its id and status. V2 `VERIFIED`: a task with the template and the free text; a second `start` starts nothing.
- [x] **AC5** `@orqestrai <text>` on a task's PR goes to its session (resumed first), and the bot confirms. V2/V3 `VERIFIED`: a conversation comment and an inline comment each give one `send`, and a stopped session is resumed first.
- [x] **AC6** `@orqestrai status` replies with step, status and note. V2 `VERIFIED`: works on the issue and on the PR.
- [x] **AC7** Errors come back as replies, and nothing is sent. V2/V3 `VERIFIED`: a MERGED task, a failed send, and a PR with no task.
- [x] **AC8** Readers, bots and comments without the `@orqestrai` prefix are ignored. V2 `VERIFIED`: no task, no send and no reply.
- [x] **AC9** Each command is handled once, also across restarts. V2 `VERIFIED`: a restart repeats nothing, and a command written while watch was stopped is handled once.
- [ ] **AC10** The README and DESIGN.md explain the App, the key and the `orqd` setup. Manual check (V5) below.

## For you to check
- [ ] **V4: a real paste into Claude Code.** In a live task session (hc, and Rex if you use it), run `orq send <id> "hello"` once while the agent works and once while it is idle. The line must arrive as its next message.
- [ ] **V5: the setup.** Follow README "GitHub issues and commands (optional)" on the machine: the App with its permissions (Issues, Pull requests and Contents), the key at mode 600 owned by `orqd`, orqd's settings, the sudoers line, and the unit. Then write `@orqestrai status` on a task's PR and see the bot reply.
- [ ] **Your settings:** `[github] repos` now maps a repo to a **project name**, not a checkout path.

## Verify
Rounds: 2. Quality gate: types, lint and tests all pass (239 tests).
Review: 1 blocking finding fixed (R1: when the bot's reply failed after a successful send, the next look sent the same message again).

## Open findings (not blocking)
- R2: time is read with `Date` in `comment-feed.ts` and `github.ts`, not Effect `Clock`. CODING_STANDARDS rule 11's `fetch` owner list does not name `github.ts`.
- There are two fake GitHub servers in the tests: `test/fake-github.ts` (impl) and the one in `test/watch-bot.test.ts` (verify). L3 makes the next task reuse the first.

## Learn
- **L1** verify-cli says how to drive `orq watch` against the fake GitHub, and that a real paste into Claude Code is a manual check: `.claude/skills/verify-cli/SKILL.md`.
- **L2** verify-cli also runs `bun run check` on an e2e file: `.claude/skills/verify-cli/SKILL.md`.
- **L3** testing.md names the GitHub fake, so later tasks reuse it: `.orqestrai/testing.md`.

## Decisions
- Watch runs as `orqd` and holds the key. Task actions (`new`, `send`, `status`) run as you through `[watch] orq`, for example `sudo -u orq -D … orq` (ADR 0007).
- The session gets only the `@orqestrai` line, its author and the PR link. A review-comments skill in orq-skills (separate task) will read all the comments.
- New commands: `orq send <id> "<text>"` and `orq status <id> [--json]`.
- Automations are read from the repo on GitHub, because `orqd` cannot read your checkouts.

## Risk
Medium: a new outside integration and a security boundary (the key and a sudo rule). Blast radius: `orq watch` (rewritten) and the changed meaning of `[github] repos`. `orq status` and the session hosts only gain additions; `orq new` and `orq resume` are unchanged.
