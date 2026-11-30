---
id: T-0005
created: 2026-11-30T12:33:48.788Z
---

Spike: check what Antigravity CLI (agy) supports, so that orq can run its task sessions in agy as well as in Claude Code. Interactive only: never headless (-p). Check on this machine and in the agy docs, and write a report (a table: feature, works yes/no/partly, how, proof) with a recommendation for the agy adapter. Check: (1) start with a first prompt that is a slash command or a skill call (-i); (2) the model per session (--model) and whether /model stays; (3) --add-dir; (4) install of skills and a plugin, at user and project scope; (5) a PreToolUse hook that denies a call with a reason; (6) a SessionStart hook after compaction and on resume; (7) subagents: own model, fresh context, can they be continued with a follow-up; (8) pre-accept the folder trust for a new worktree; (9) a question tool (like AskUserQuestion) and a hook after it that sees the user's answer; (10) running a shell command with !; (11) resume a conversation (--continue, --conversation <id>). Also check for GitHub (no agy needed): does a machine user get a notification in GET /notifications when a PR it opened is merged? No code changes to orq in this task.
