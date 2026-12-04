<!-- orqestrai T-0017. Written by ship from the task files in .orqestrai/tasks/T-0017/. -->

## What and why
Starting and seeing tasks needed a running orq-server. Projects had no names, and only claude
could run a task. Now `orq new --project <p> --playbook <b> "<request>"` launches a task with
no server. It writes `~/.orq/tasks/T-NNNN/STATE`, makes the worktree from origin's base, and
opens a Herdr tab running claude or agy from the home repo. `orq status` shows every task from
STATE, as a live terminal view or as HTML. The playbooks (orq-skills) write STATE after it is
created; orq only creates and reads it.

## Acceptance criteria
- [x] **AC1** `orq new` writes STATE in the documented format and prints the id. V1 `VERIFIED`: STATE has the 8 keys and the request.
- [x] **AC2** Numbers are highest + 1, at least T-0019; concurrent launches get different numbers. Impl tests B1 (race), B2.
- [x] **AC3** Worktree `~/.orq/worktrees/<project>/T-NNNN-<slug>` on the task branch, from origin's base now. V1 `VERIFIED`: HEAD is the commit pushed after the last fetch.
- [x] **AC4** claude session in the project's space, cwd = home repo, `--add-dir=<worktree>`, `ORQ_TASK`/`ORQ_STATE`, home repo trusted. V1 `VERIFIED`: the fake hc log.
- [x] **AC5** `agent = "agy"` runs `agy --add-dir … -i "/orq:<b> T-NNNN"` and trusts the home repo in agy's settings. Impl test B5 (fake hc; agy itself not run).
- [x] **AC6** Unknown project: fails, names the known ones, no task folder. Impl test B6.
- [x] **AC7** Space not open: task kept (`new / TODO`), prints the space and a hand command, exits non-zero. Impl test B7.
- [x] **AC8** Failed worktree: git's reason, no task folder. Impl test B8.
- [x] **AC9** `orq status`: BLOCKED, WAITING FOR ME (oldest first), rest by id; old finished hidden; broken STATE is a row. V2 `VERIFIED`.
- [x] **AC10** Live redraw in a terminal, exits on `q`. V3 `VERIFIED` (driven, pty capture).
- [x] **AC11** `orq status --html` writes `~/.orq/status.html` with the same rows. V2 `VERIFIED`.
- [x] **AC12** `orq start` and `orq watch` are gone; `--help` lists `new` and `status`. V4 `VERIFIED`.
- [x] **AC13** STATE format in `docs/state.md`. V4 `VERIFIED`.
- [x] **AC14** `.claude/skills/verify-cli/SKILL.md`. V4 `VERIFIED`.

## For you to check
None.

## Verify
Rounds: 2. Quality gate: types pass, lint pass, tests pass (135), Opengrep pass (run locally with CI's pinned version).
Review: 0 blocking findings. Round 2 fixed the PR feedback: the e2e test is named in domain words (`test/launch-and-status.test.ts`); its bare origin is on `main` (CI's git defaults to master); the status HTML uses `Bun.escapeHTML` and no template literals (Opengrep).

## Open findings (not blocking)
- R1: the unknown-project test (B6) asserts too loosely that the known projects are named.
- If writing STATE fails after the worktree is made, the worktree and branch stay (the folder is removed); outside AC8.
- V3: the live redraw was seen, the 2 s interval not timed.
- The hc failure-path tests in `test/herdr.test.ts` take over 5 s on a busy machine; run with `--timeout 60000`.

## Learn
- **L1** ADR 0005: task state is a STATE file orq only creates; sessions run from the home repo (`docs/adr/0005-…`; status lines of ADR 0001 and 0003 point to it).
- **L2** GLOSSARY: task session, harness, home repo, STATE; start, trigger, watch updated.
- **L3** verify-cli skill: numbers from T-0019, cwd is the home repo, the hand command, lint the e2e test; a bare origin on `main`; e2e tests named in domain words, never the task id.
- **L4** `.orqestrai/testing.md`: `orq new`/`orq status` tests need no orq-server.

## Decisions
- The old backlog `orq new`, `orq start` and `orq watch` are removed now (Q10). Tests whose setup needed them are deleted, including tests of `show`, `ls`, `set-state`, `set-request`, `resume`, `clean`, the dashboard and remote; T-0018 removes those features.
- STATE: `key: value` lines, a blank line, the request (Q11, `docs/state.md`). Numbers from T-0019 (Q3).
- `[projects]` table, `agent` (claude | agy) and `home` in the user settings (Q4, Q5). The tab opens in the project's Herdr space (Q6).
- The session runs in the home repo with the worktree as `--add-dir`; orq trusts the home repo, not the worktree (ADR 0005, ADR 0001).
- Cleaning up new tasks (worktree, branch) is out of scope (Q12).

## Risk
medium: removing `start`/`watch` drops test coverage of `show`, `ls`, `set-state`, `set-request`, `resume`, `clean` and the dashboard until T-0018, while the current plugin still uses `show`/`set-state`. orq writes the user's Claude and agy config files (trust). Numbering is concurrent. Blast radius: starting tasks (the old way is gone at merge), `~/.claude.json`, agy `settings.json`. Until T-0018, a task added to orq-server (e.g. by the GitHub trigger) could reuse an id from `~/.orq/tasks`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
