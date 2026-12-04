---
id: T-0017
status: approved
risk: medium
---

# A small orq: `orq new` launches a task with no server, `orq status` shows all tasks

## Open decisions
none

## Decisions
(Brief: Q1–Q9.)
- Q10 Old `orq new`: remove it now, not rename. Read as: the old `new`, `start` (it starts
  only what the old `new` added) and `watch` (it only runs `start`) go, with their tests.
  Tests of behavior the new `orq new` keeps (hc sessions, settings) move onto the new
  command; tests of server features whose setup needs the old `new`/`start` (show, ls,
  set-state, resume, clean, dashboard, remote) are deleted, since T-0018 removes those
  features. This changes brief Q2 ("other old commands stay until T-0018") for `start` and
  `watch`.
- Q11 STATE format: `key: value` lines, a blank line, the request as the body (below).
- Q12 Cleanup of new tasks (worktree, branch): out of scope; T-0018 or a follow-up.
- Q13 verify-cli: write `.claude/skills/verify-cli` as the first wave; CLI checks are e2e.
- Q15 Approve SPEC.md: yes.
- Q14 Seams: the `orq` program as a process, temp `ORQ_HOME`, settings file, bare git
  origin, fake hc, no orq-server; the live TUI redraw is one driven check.

## Acceptance criteria
- **AC1** `orq new --project <p> --playbook <b> "<request>"` creates `~/.orq/tasks/T-NNNN/STATE`
  in the STATE format: project, task, playbook, step `new`, status `TODO`, empty note,
  worktree, branch `orq/T-NNNN-<slug>`, and the request as the body. It prints the id.
- **AC2** The number is the highest in `~/.orq/tasks` + 1, at least T-0019. When the folder
  for that number already exists (another launch took it), it takes the next one; two
  concurrent launches get two different numbers.
- **AC3** The worktree is `~/.orq/worktrees/<project>/T-NNNN-<slug>`, on the task branch,
  made from the base branch as it is on origin right now (a commit pushed after the
  checkout's last fetch is in it).
- **AC4** With `agent` unset or `claude`, a session opens in the project's Herdr space whose
  working directory is the home repo, running `claude --model <model> --add-dir=<worktree>
  [--add-dir=<add_dirs>…] "/orq:<b> T-NNNN"` with `ORQ_TASK` and `ORQ_STATE` set; the home
  repo is pre-trusted in Claude's config.
- **AC5** With `agent = "agy"`, the session runs `agy --add-dir <worktree> [--add-dir …] -i
  "/orq:<b> T-NNNN"`, and the home repo is in agy's `trustedWorkspaces`.
- **AC6** An unknown project fails, names the known projects, and creates no task folder.
  A missing `--project` or `--playbook` is a usage error.
- **AC7** When the project's space is not open, `orq new` exits non-zero, keeps the task
  (STATE `new / TODO`, worktree), and prints the space to open and a shell command that
  starts the session by hand.
- **AC8** When the worktree cannot be made, `orq new` fails with git's reason and leaves no
  task folder.
- **AC9** `orq status` (stdout not a terminal) prints one row per task: project, task,
  playbook, step, status, note. BLOCKED first, then WAITING FOR ME (longest waiting first),
  then the rest by id. MERGED and DROPPED tasks not changed for 3 days are left out. A task
  folder with a missing or unreadable STATE is a row that says so; it does not stop the
  others. No tasks: it says so.
- **AC10** `orq status` in a terminal redraws the table every 2 s, shows a change to a STATE
  file without restarting, and exits on `q`.
- **AC11** `orq status --html` writes `~/.orq/status.html`, a static page with the same rows
  in the same order, and prints its path.
- **AC12** `orq start` and `orq watch` no longer exist; `orq --help` lists the new `new`
  and `status`.
- **AC13** The STATE format is documented in `docs/state.md`.
- **AC14** `.claude/skills/verify-cli/SKILL.md` says how to drive `orq` for a check.

## STATE format
```
project: orqestrai
task: T-0019
playbook: feature
step: new
status: TODO
note:
worktree: /home/orq/.orq/worktrees/orqestrai/T-0019-add-dark-mode
branch: orq/T-0019-add-dark-mode

Add a dark mode ...
```
One `key: value` per line up to the first blank line; the rest is the request. status is
one of TODO, IN PROGRESS, WAITING FOR ME, BLOCKED, DROPPED, MERGED; step and playbook are
free text; note is one line. Unknown keys are allowed and ignored. orq writes it once; the
playbooks write every change after.

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| `orq new`: take the next number | resource contention | two launches can read the same highest number at once; the claim is an atomic mkdir of the task folder (the consistency unit), the loser tries the next number |
| `orq new`: worktree, STATE, session | integration | the hard part is git, the file system, hc and the harness config in order, and what is left when a step fails |
| `orq status` (table, TUI) | transformation & presentation | reads STATE files, changes nothing |
| `orq status --html` | transformation & presentation | renders the same rows to a file; rebuilt each run |
| removing old `new`, `start`, `watch` | n/a — removal |  |

## Seams
- `orq new …` as a process, with a temp `ORQ_HOME`, a settings file (`ORQ_CONFIG`), a bare
  git origin, the fake hc (`ORQ_HC`), a temp `CLAUDE_CONFIG_DIR` and `HOME` (agy settings):
  the created files, the fake hc's log (argv, env, cwd, label), the trust entries, stdout,
  exit code.
- `orq status [--html]` as a process over task folders made by `orq new` and edited the
  way a playbook edits STATE: stdout, the HTML file.

## Behaviors
- **B1 (AC2)** Two launches at the same moment get different task numbers.
  Given a project. When two `orq new` run concurrently. Then two task folders with different
  ids, each with its own STATE. Level: integration. Seam: `orq new`. Pattern: race.
- **B2 (AC2)** Numbering continues from the highest task and starts at T-0019.
  Given no tasks, then a task folder T-0042 already present. When `orq new`. Then T-0019,
  then T-0043. Level: integration. Seam: `orq new`. Pattern: history-dependent.
- **B3 (AC3)** The worktree has the base as it is on origin now.
  Given a commit pushed to origin after the checkout's last fetch. When `orq new`. Then the
  worktree's HEAD contains it, on branch `orq/T-NNNN-<slug>`. Level: integration. Seam: `orq new`.
- **B4 (AC4)** The claude session runs from the home repo with the worktree added.
  Given settings with `home`, `model`, `add_dirs`. When `orq new`. Then the fake hc ran the
  claude argv in AC4 with cwd = home, the project's space label, env `ORQ_TASK` and
  `ORQ_STATE`; the home repo is trusted in `CLAUDE_CONFIG_DIR`. Level: integration. Seam: `orq new`.
- **B5 (AC5)** With agy, the session runs agy and trusts the home repo for agy.
  Given `agent = "agy"`. When `orq new`. Then the fake hc ran the agy argv in AC5; agy's
  settings list the home repo in `trustedWorkspaces`, other keys kept. Level: integration.
  Seam: `orq new`.
- **B6 (AC6)** An unknown project is refused before anything is made.
  Given `[projects]` with `a` and `b`. When `orq new --project c`. Then exit non-zero, the
  message names `a` and `b`, no task folder. Level: integration. Seam: `orq new`.
  Pattern: expected no-op (paired with B4).
- **B7 (AC7)** A space that is not open keeps the task and tells how to start it.
  Given the fake hc has no terminal in the space. When `orq new`. Then exit non-zero, STATE
  `new / TODO`, the worktree exists, output names the space and a `cd <home> && claude …`
  command. Level: integration. Seam: `orq new`.
- **B8 (AC8)** A failed worktree leaves no task.
  Given the task branch name already exists in the checkout. When `orq new`. Then exit
  non-zero with git's reason, no task folder. Level: integration. Seam: `orq new`.
- **B9 (AC9)** Waiting tasks come first; old finished tasks are hidden; a broken STATE is a row.
  Given tasks made by `orq new`, then edited as a playbook would (BLOCKED, WAITING FOR ME
  twice with different times, MERGED 4 days ago, MERGED today), and one folder without
  STATE. When `orq status`. Then the order and rows of AC9. Level: integration.
  Seam: `orq status`. Pattern: time-dependent (file times set in the given).
- **B10 (AC11)** `--html` writes the same rows to `~/.orq/status.html`.
  Level: integration. Seam: `orq status --html`.
- **E2E (verify):** V1–V4 below.

## Design
- The session's working directory is the home repo; the harness pre-trusts the home repo
  (its cwd), not the worktree: the trust dialogs are about the cwd, and `--add-dir` needs no
  trust. Nothing to untrust per task. ADR 0001 still applies (orq writes Claude's trust).
- Root `~/.orq` (`ORQ_HOME`, read in config): `tasks/T-NNNN/STATE`,
  `worktrees/<project>/T-NNNN-<slug>`, `status.html`.
- User settings gain `home` (default `~/Projects/home`), `agent` (`claude` | `agy`, default
  claude) and `[projects]` (name → checkout path). Base branch and Herdr space come from the
  project's checkout as today (`base_branch`, `herdr_session`).
- Order in `orq new`: resolve project, settings and base, fetch the base → claim the number
  (mkdir) → `git worktree add -b` → write STATE → open the session. A failed worktree step
  removes the task folder.
- Session env: `ORQ_TASK`, `ORQ_STATE`. The old `ORQ_WORKTREE/BASE/DATA` are not passed.
- agy: no `--model` (orq's `model` is a Claude name). The agy command is a second Harness
  adapter; the entry picks it from `agent`. The SessionHost opens at a given cwd (now the
  home repo) instead of the worktree.
- `orq status` sorts BLOCKED, WAITING FOR ME (oldest STATE change first), then by id; "since"
  is STATE's modification time. Not a terminal: print once. No TUI library: clear and
  redraw with ANSI codes, raw stdin for `q`.
- STATE parsing and formatting, the sort and the 3-day filter are pure functions in a core
  `tasks` module; the CLI shell reads files and prints.

## Tasks
### Wave 1
- **W1.1** Write `.claude/skills/verify-cli/SKILL.md`: build/run `orq` from source, a temp
  `ORQ_HOME`/`ORQ_CONFIG`/`HOME`/`CLAUDE_CONFIG_DIR`, a bare git origin, the fake hc and its
  log. Touches: `.claude/skills/verify-cli/`. Serves: AC14.
- **W1.2** Remove the old `new`, `start`, `watch`: commands, `addTask`/`startTask`, `watch.ts`,
  their tests and the tests whose setup needs them (Q10); README lines. Touches:
  `packages/cli/src/{cli,task,watch}.ts`, `test/*`, `README.md`. Serves: AC12. Tests: the
  suite stays green.

### Wave 2
- **W2.1** STATE module (format, parse, the six statuses), `ORQ_HOME`, settings `home`,
  `agent`, `[projects]`; `orq new` up to and including STATE (number claim, worktree,
  failure cleanup), no session yet; `docs/state.md`. Touches: `packages/core/src/tasks/`,
  `packages/core/src/config/`, `packages/cli/src/{cli,new}.ts`, `docs/state.md`, `test/new.test.ts`.
  Serves: AC1, AC2, AC3, AC6, AC8, AC13. Tests: B1, B2, B3, B6, B8.

### Wave 3
- **W3.1** Open the session from `orq new`: SessionHost at a cwd, Claude command with the
  playbook prompt and env, trust of the home repo, the agy Harness adapter and its trust,
  the space-not-open output; move the kept hc and settings tests onto the new `orq new`.
  Touches: `packages/core/src/sessions/`, `packages/cli/src/{cli,new}.ts`, `test/herdr.test.ts`,
  `test/config.test.ts`, `test/new.test.ts`. Serves: AC4, AC5, AC7. Tests: B4, B5, B7.

### Wave 4
- **W4.1** `orq status`: rows, sort, filter, broken STATE, print once off a terminal, live
  redraw and `q` on a terminal, `--html` to `~/.orq/status.html`. Touches:
  `packages/core/src/tasks/`, `packages/cli/src/{cli,status}.ts`, `test/status.test.ts`.
  Serves: AC9, AC10, AC11. Tests: B9, B10.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1, AC3, AC4 | cli | e2e | set up a project in `[projects]`, run `orq new --project p --playbook feature "Add X"`; see the id, STATE as in the format, the worktree on its branch, the fake hc's claude command from the home repo | the e2e test |
| V2 | AC9, AC11 | cli | e2e | launch three tasks, edit their STATE as a playbook would (one WAITING FOR ME, one BLOCKED), run `orq status` and `orq status --html`; see the order and the same rows in the HTML | the e2e test, the HTML file |
| V3 | AC10 | cli | driven | run `orq status` in a terminal, change a STATE status, see it within ~2 s, press `q`; a test cannot judge a redrawing terminal cheaply | a terminal capture |
| V4 | AC12, AC13, AC14 | cli | e2e | `orq start` is an unknown subcommand; `orq --help` lists `new` and `status`; `docs/state.md` and the verify-cli skill exist | the e2e test |
| V5 | AC2, AC5–AC8 | cli | — | covered by impl tests B1, B2, B5–B8 | test run |

## Risk
medium: removing `start`/`watch` and their tests drops test coverage of `show`, `ls`,
`set-state`, `resume`, `clean` and the dashboard until T-0018 removes them, while this
plugin still uses `show`/`set-state`; orq writes the user's Claude and agy config files
(trust); numbering is concurrent. Blast radius: starting tasks (the old way is gone at
merge), the user's `~/.claude.json` and agy `settings.json`. Priority: it is the new
launcher the other work waits on.

## Assumptions
- No task is added to orq-server between this merge and T-0018 (ids could repeat).
- agy is not installed here; its command and trust are proven only against the fake hc
  and a temp settings file until T-0012.
- After merge, tasks are started with the new `orq new`; the current plugin's `orq:task`
  does not run them (it expects `orq show`); the orq-skills playbooks are the target.

## Impl notes
- W2.1: the settings key `home` (the home repo) maps to `ORQ_HOME_REPO`, because `ORQ_HOME` is the `~/.orq` root.
- W3.1: any session failure (space not open, hc ls/get fails, unreadable output, no label) keeps the task (`new / TODO`, worktree) and exits non-zero, because the space-not-open rule (AC7) is the same situation.
- W3.1: agy also gets `ORQ_TASK` and `ORQ_STATE`, because the playbooks find STATE the same way in both harnesses.
- W3.1: the Harness port keeps `untrust` (no-op for agy) while `orq clean` uses it; T-0018 removes both.
- W3.1: the careful JSON-config edit moved to `sessions/json-file.ts`, shared by the Claude and agy trust.
- W4.1: a broken or missing STATE is a row with status UNREADABLE and the reason as its note, sorted by id with the rest; live mode needs both stdin and stdout to be terminals, else it prints once.
