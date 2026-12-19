# Glossary

- **Herdr space**: a group of terminals in the Herdr app, shown as one window with tabs. Only
  the app creates spaces. hc calls it a session: the part of a terminal's `where` before
  " / ", and the label `herdr.space`; the config key is `session` (or the older
  `herdr_session`). Say *space*.
- **Project's space**: the Herdr space or Rex session a project's task sessions open in:
  `session`, else `herdr_session`, in `.orqestrai/config.toml`, else the repository's
  directory name. A Herdr space is *open* when at least one live terminal is in it (hc cannot
  list spaces); a Rex session is open when `rex ls --json` lists it, and orq creates it if not.
- **Task session**: the agent session (`claude` or agy) orq starts for one task, in the hc
  terminal `orq-t-NNNN` or the Rex window `T-NNNN`. It runs in the folder orq runs in, with the worktree
  added (`--add-dir`), not in the worktree (ADR 0005). Not a Herdr space or Rex session.
- **STATE**: the file `./.orq/tasks/T-NNNN/STATE`, a task's state for `orq new` and
  `orq status` (`docs/state.md`). orq writes it once; the playbooks write the rest.
- **Backlog task**: a task that was added but not started: status TODO and no worktree, branch
  or session. The dashboard shows these as the backlog. _Avoid_: queued task, pending task.
- **Start (a task)**: was `orq start` (removed in T-0017); `orq new` now makes the branch,
  worktree and session at once. A started task is never started again; it is resumed.
- **Automation**: a file `.orqestrai/automations/<name>.md` in a project: front matter
  (`provider`, `event`, `labels`) says when it fires, the body is the request template.
- **Trigger**: an outside event that adds a backlog task on orq-server, a label on a GitHub issue
  (`orq trigger github`, in a GitHub Actions job). Since T-0017 nothing starts it; T-0018 removes it.
- **Watch**: `orq watch`, run as the OS user `orqd`. It acts as the GitHub App "orqestrai": it makes
  a task of each open issue with an automation's label, and answers Bot commands. It runs every
  task action as the task user through `[watch] orq`.
- **Bot command**: a comment that starts with `@orqestrai`, from a user with write access: `start`
  (an issue's task), `status`, or text for a task's session (on its PR).
- **Task repo**: a task's `repo` field. For a GitHub task that has not started it is the GitHub
  name (`owner/name`, the only form the trigger accepts); `orq start` replaces it with the
  checkout's path. Code that runs git or reads files there must first
  check that it is a path (`orq clean` of a never-started task).
- **Harness**: the program that runs a task session and its agent (Claude Code, or agy when
  the `agent` setting says so; pi later). orq starts it and pre-trusts the folder orq runs in for it.
  _Avoid_: agent (that word is for the plugin's subagents: implementer, reviewer…), runner.
- **Session host**: what keeps a task session alive and lets you attach to it: herdr-core
  (`hc`) or Rex. `orq new` chooses it per task: `--host`, else the terminal it runs in (Herdr
  or Rex), else the `host` setting, else herdr. A task keeps its host; `orq resume` reopens it there. _Avoid_: terminal
  manager.
- **Rex session**: a group of windows in Rex, the Rex counterpart of a Herdr space. A project's
  task sessions open as windows labelled `T-NNNN` in the project's Rex session; orq creates the
  Rex session when it is missing. Not a task session.
- **Sandbox**: the command a task session runs inside, limiting what it can touch (Fence now,
  or none). _Avoid_: container.
- **TaskStore**: where orq-server keeps task state: tasks, events, links and task files (SQLite
  now). Only orq-server uses it. _Avoid_: database (say *the state*), db.
- **Research (task)**: a task that answers a question with evidence and a recommendation and
  changes no product code. It runs the research playbook; its result is a report in
  `docs/research/`. _Avoid_: spike, investigation. Not the same as the **research step**
  (`orq set-state <id> research`, only in the research playbook) or `RESEARCH.md` (the
  feature playbook's triage file, which a research task does not write).
