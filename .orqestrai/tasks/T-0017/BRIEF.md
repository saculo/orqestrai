---
id: T-0017
status: approved
---

# A small orq: `orq new` launches a task with no server, `orq status` shows all tasks

**Category:** feature

**Triage check:** Not built. Looked at `orq new`/`orq start` (they need orq-server and its
SQLite), `orq ls` and the dashboard (server only), the settings (no project registry, no
agent setting), `~/.orq` (does not exist), agy (spike only, no code). Out-of-scope match:
none (only `orq-init-writes-workflow.md`, unrelated). Related: T-0011 was dropped for this
task; T-0018 removes the server and the rest after this one merges.

**Current behavior:** Starting a task needs a running orq-server: `orq new` adds a backlog
row to its SQLite (global max+1 id), `orq start` makes the worktree and opens a Claude
session in the worktree, in the project's Herdr space. Task state lives only in the server;
`orq ls` prints it by id and the server's dashboard shows "Needs you" first. Projects are
not named anywhere; only `claude` can run a task.

**Desired behavior:**
- `orq new --project <name> --playbook <name> "<request>"`, with no server:
  - finds the project's checkout by name in a `[projects]` table of the user settings; an
    unknown name fails and lists the known names;
  - takes the next global task number: highest in `~/.orq/tasks` + 1, never below T-0019;
    claims it by creating `~/.orq/tasks/T-NNNN/` (an atomic mkdir); when another launch got
    there first, it tries the next number;
  - writes `~/.orq/tasks/T-NNNN/STATE`: project, worktree, branch, playbook, step `new`,
    status TODO, request;
  - creates the worktree on a new task branch from the freshly fetched base branch;
  - opens a Herdr tab in the project's space that runs the user's agent from the home repo
    (`~/Projects/home`) with `--add-dir <worktree>`: `claude "/orq:<playbook> T-NNNN"`, or
    agy with the same command when the user's `agent` setting says agy (default claude);
  - when the project's space is not open: says so, keeps the task, and prints the command
    that opens its session later.
- `orq status` reads `~/.orq/tasks/*/STATE` and shows project, task, playbook, step and
  status for every task except MERGED/DROPPED ones older than 3 days, WAITING FOR ME and
  BLOCKED first. In a terminal it redraws every 2 s until `q`. `--html` writes one static
  HTML file and prints its path (no server, not live).
- STATE is a small documented file and the contract with the orq-skills playbooks: status
  is one of TODO, IN PROGRESS, WAITING FOR ME, BLOCKED, DROPPED, MERGED; step and playbook
  are free text. orq only creates it; the playbooks write every change after, including
  MERGED. The request is kept only in STATE.
- Errors: a missing or broken STATE file is shown as such by `orq status`, not fatal.

**Who sees it:** the user, when they start a task (from the home session or any shell) and
when they check what waits for them; the orq-skills playbooks, which read and write STATE.

**Scope:**
- The new `orq new` (replaces the old one) and `orq status` (TUI and `--html`).
- The STATE format, documented.
- User settings: `[projects]` table, `agent` (claude | agy).
- Opening the session through the existing session-host and harness ports, with a new agy
  harness adapter following `docs/spikes/agy.md`.

**Out of scope:**
- Removing orq-server, the dashboard, `start`, `set-state`, `create-artifact`, the plugin's
  skills, the GitHub trigger (T-0018).
- Changing the orq-skills playbooks to write STATE (they follow this format later).
- A backlog (a task that is added but not started).
- Proving agy live (T-0012).

**Open decisions:** none.

**Decisions:**
- Q1 Direction: feature, not built; build `orq new` + `orq status` on `~/.orq/tasks`, no server.
- Q2 Old `orq new`: replaced now; other old commands stay until T-0018.
- Q3 Numbering: `~/.orq/tasks` starts at T-0019, so ids and branches never repeat.
- Q4 Projects: a `[projects]` table in the user settings; unknown name fails and lists known ones.
- Q5 agy: `agent = "claude" | "agy"` user setting now, default claude; agy unproven until T-0012.
- Q6 Herdr space: the project's space (`herdr_session` or repo dir name).
- Q7 `orq status`: all but finished > 3 days, waiting/blocked first, TUI redraws every 2 s until `q`, `--html` writes a static file.
- Q8 STATE: the six statuses; step and playbook free text; orq writes step `new`, TODO; playbooks write the rest incl. MERGED; request only in STATE.

**Assumptions:**
- No task is added to orq-server (e.g. by the GitHub trigger) between this merge and
  T-0018; otherwise its next id could repeat one in `~/.orq/tasks`.
- The home repo's path is a user setting, default `~/Projects/home` (decided in plan).
- The agy command may not work until T-0012 proves it; claude is the default.
- Until the playbooks write STATE, tasks started by the new `orq new` stay `new / TODO` in
  `orq status`.
