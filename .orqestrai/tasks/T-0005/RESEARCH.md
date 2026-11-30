---
id: T-0005
---

# Research: what orq needs from the agent CLI today

Questions were asked without the request, so the findings describe the code as it is.

## A task session is one `claude` command with a slash-command first prompt; resume starts a fresh conversation

**Question:** How does orq start and resume a task session; what command line does it build?

`orq start` and `orq resume` both call `openSession`, which runs the command from
`sessionCommand` in an `hc run --bg` terminal named `orq-<id>`. The command is
`[sandbox…] env ORQ_TASK=… ORQ_WORKTREE=… ORQ_BASE=… ORQ_DATA=… claude --model <model>
[--add-dir=<dir>…] "/orq:task <id>"`. There is no `--resume`/`--continue`: a resumed session
is a new conversation, and the state comes from the task files and the database.

**Evidence:**
- `packages/cli/src/herdr.ts:13-36`: `sessionCommand` (checked).
- `packages/cli/src/herdr.ts:127-168`: `openSession`; `trust(worktree)` first.
- `packages/cli/src/cli.ts:85-92`: `orq resume` calls `openSession` with the stored worktree.

**Tests:** `test/herdr.test.ts`, `test/orq.test.ts`, `test/backlog.test.ts`.

## orq pre-trusts a worktree by writing Claude's config file

**Question:** How is a new worktree made trusted before the session opens?

`trust` sets `projects[<worktree>].hasTrustDialogAccepted = true` in
`$CLAUDE_CONFIG_DIR/.claude.json` (or `~/.claude.json`), atomically; `untrust` removes it on
`orq clean`. The key is undocumented (ADR 0001).

**Evidence:**
- `packages/cli/src/trust/index.ts:10,48-63`.
- `docs/adr/0001-orq-writes-claude-trust-entries.md`.

**Tests:** `test/orq.ts` points `CLAUDE_CONFIG_DIR` at a temp dir.

## The plugin has one hook: a PreToolUse guard that denies with exit 2 and a reason on stderr

**Question:** What hooks does the plugin register, and how do they deny or inject context?

`plugin/hooks/hooks.json` registers PreToolUse on `Bash|Read|Grep|Glob|Write|Edit|MultiEdit|NotebookEdit`
running `orq guard`. The guard reads the hook JSON (`tool_name`, `tool_input`) from stdin,
allows everything when `ORQ_TASK` is unset, and denies by writing `orqestrai guard <G#>:
<reason>` to stderr with exit 2. No SessionStart or PostToolUse hook; nothing injects context.

**Evidence:**
- `plugin/hooks/hooks.json:3-8` (checked).
- `packages/cli/src/guard/main.ts:12-34`, `packages/cli/src/guard/decide.ts:1-10,54-56`.

**Tests:** `test/guard.test.ts`, `test/plugin.test.ts`.

## The plugin is installed from the repo's own marketplace, user scope by default

**Question:** How is the plugin installed, and at what scope?

`claude plugin marketplace add saculo/orqestrai` then `claude plugin install orq@orqestrai`
(user scope), or enabled in a project's committed `.claude/settings.json`. No orq code
writes plugin settings; `orq init` prints the hint.

**Evidence:**
- `.claude-plugin/marketplace.json`, `plugin/.claude-plugin/plugin.json`.
- `README.md:18-19`, `DESIGN.md:418`, `packages/cli/src/cli.ts:38`.

**Tests:** `test/plugin.test.ts:41`, `test/init.test.ts:36`.

## The skills use subagents with their own model and tools, but never continue one, never use a question tool or `!`

**Question:** Which plugin parts depend on Claude Code-specific features?

- Slash command / skill entry: first prompt `/orq:task <id>`.
- Subagents by name (`orq:researcher`, `orq:implementer`, `orq:reviewer`, `orq:verifier`,
  `orq:learner`), defined in `plugin/agents/*.md` with `tools:` and `model:` frontmatter
  (sonnet/opus); impl starts several in parallel.
- A subagent with a gap is re-launched with the answer, not continued
  (`plugin/skills/workflow/impl/SKILL.md:55,70`).
- Questions go out in plain text through `orq set-state … "WAITING FOR ME"`; the skills say
  not to use a question tool (`plugin/skills/workflow/task/SKILL.md:70`).
- No `!` shell commands found.

**Tests:** `test/plugin.test.ts`.

## orq learns a PR is merged by running `gh pr view` on demand, as the local `gh` user

**Question:** Does anything poll GitHub for PR state?

`syncMerged` runs `gh pr view <ref> --json url,state,headRefOid` inside `orq show`, `orq ls`,
`orq set-state … ship` and `orq clean`; no timer, no REST `/notifications`. Identity is the
logged-in `gh` user.

**Evidence:**
- `packages/cli/src/pr.ts:20-57`; callers `packages/cli/src/cli.ts:114,122,137`, `packages/cli/src/clean.ts:56`.

**Tests:** probably `test/clean.test.ts`, `test/orq.test.ts`.

## Open

- `agy` is not installed on this machine (`which agy`, fish `type agy`: not found); `gh`
  is logged in as the user's own account (`saculo`), not a machine user.
