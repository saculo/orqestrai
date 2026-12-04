---
id: T-0017
created: 2026-12-01T21:16:02.529Z
---

A small orq: a launcher and a status view, with no server. (1) orq new --project <name> --playbook <name> "<request>" takes the next global task number from ~/.orq/tasks (highest + 1, made with mkdir so two launches cannot get the same number; on a clash, try the next one), writes ~/.orq/tasks/T-NNNN/STATE (project, worktree, branch, playbook, step, status, request), creates the project worktree from the latest base branch, and opens a Herdr tab that runs the agent from ~/Projects/home with --add-dir <worktree>: claude "/orq:<playbook> T-NNNN", or agy with the same command (setting per user). (2) orq status shows all tasks from ~/.orq/tasks/*/STATE as a TUI (live) and as HTML with --html: project, task, playbook, step, status, waiting for me first. The STATE format is the contract with the orq-skills playbooks (orq-skills task: task-file contract and STATE); agree it with that task first. The playbooks write STATE; orq only creates and reads it. Context: decided 2026-12-01 in the home session: skills (orq-skills) are the product and know nothing about orq; orq is a small adapter around them.
