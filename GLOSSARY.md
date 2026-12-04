# Glossary

- **Herdr space**: a group of terminals in the Herdr app, shown as one window with tabs. Only
  the app creates spaces. hc calls it a session: the part of a terminal's `where` before
  " / ", and the label `herdr.space`; the config key is `herdr_session`. Say *space*.
- **Project's space**: the Herdr space a project's task sessions open in: `herdr_session` in
  `.orqestrai/config.toml`, else the repository's directory name. It is *open* when at least
  one live terminal is in it (hc cannot list spaces).
- **Task session**: the Claude session orq starts for one task, in the hc terminal
  `orq-t-NNNN`, in the task's worktree. Not a Herdr space.
- **Backlog task**: a task that was added but not started: status TODO and no worktree, branch
  or session. The dashboard shows these as the backlog. _Avoid_: queued task, pending task.
- **Start (a task)**: make a backlog task's branch and worktree from the latest base branch and
  open its task session (`orq start`). A started task is never started again; it is resumed.
- **Automation**: a file `.orqestrai/automations/<name>.md` in a project: front matter
  (`provider`, `event`, `labels`) says when it fires, the body is the request template.
- **Trigger**: an outside event that adds a backlog task, now a label on a GitHub issue
  (`orq trigger github`, in a GitHub Actions job). A trigger always starts its task:
  `orq watch` runs `orq start` for it.
- **Watch**: `orq watch`, on the sessions' machine: keeps orq-server's `/starts` stream open and
  starts the tasks the triggers added.
- **Task repo**: a task's `repo` field. For a GitHub task that has not started it is the GitHub
  name (`owner/name`, the only form the trigger accepts); `orq start` replaces it with the
  checkout's path from `[github] repos`. Code that runs git or reads files there must first
  check that it is a path (`orq clean` of a never-started task).
- **Harness**: the program that runs a task session and its agent (Claude Code now; Antigravity
  and pi later). orq starts it and pre-trusts the worktree for it. _Avoid_: agent (that word is
  for the plugin's subagents: implementer, reviewer…), runner.
- **Session host**: what keeps a task session alive and lets you attach to it (herdr-core
  now). _Avoid_: terminal manager.
- **Sandbox**: the command a task session runs inside, limiting what it can touch (Fence now,
  or none). _Avoid_: container.
- **TaskStore**: where orq-server keeps task state: tasks, events, links and task files (SQLite
  now). Only orq-server uses it. _Avoid_: database (say *the state*), db.
- **Research (task)**: a task that answers a question with evidence and a recommendation and
  changes no product code. It runs the research playbook; its result is a report in
  `docs/research/`. _Avoid_: spike, investigation. Not the same as the **research step**
  (`orq set-state <id> research`, only in the research playbook) or `RESEARCH.md` (the
  feature playbook's triage file, which a research task does not write).
