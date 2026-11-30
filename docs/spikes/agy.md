# Spike: can orq run task sessions in Antigravity CLI (agy)?

Task T-0005, 2026-11-30. This report comes from documentation only. agy was not installed or
run (see BRIEF.md, Q3), so no row is proven on a machine. It covers interactive agy only,
never `-p`.

## Sources

- **agy docs**, at `antigravity.google/docs/...`. The network proxy blocked these pages (403),
  so their quotes come from search-engine snippets. Check the wording in a browser before
  relying on it.
- **agy changelog and issues**, at
  [github.com/google-antigravity/antigravity-cli](https://github.com/google-antigravity/antigravity-cli).
  These were read in full, and their quotes are verbatim. The latest version is 1.5.20.
  `CL 1.5.16` means the `## 1.5.16` section of `CHANGELOG.md`, and `#1302` means issue 1302.
- **agy is Gemini CLI's successor, not a fork.** It is closed source, it has its own hook
  protocol, and there is a migration guide (`/docs/cli/gcli-migration/`). Every row below
  comes from agy sources; none comes from Gemini CLI docs.

## What orq uses today (RESEARCH.md)

A task session runs this command:

`env ORQ_TASK=… claude --model <m> [--add-dir=<d>…] "/orq:task <id>"`

- `orq resume` starts a fresh conversation, because the state is in the task files.
- The worktree is pre-trusted in `~/.claude.json`.
- The plugin holds the skills, five subagents with their own model and tools, and one
  PreToolUse guard. The guard denies a call with exit 2 and a reason on stderr.
- The skills ask questions in plain text, never with a question tool, and use no `!` commands.

## Results

| # | Feature | Works | How in agy | Proof |
|---|---|---|---|---|
| 1 | First prompt that is a slash command or a skill | partly | `agy -i "<prompt>"` (`--prompt-interactive`) starts an interactive session with a first prompt. A skill named `x` becomes the command `/x`. The docs do not say whether an `-i` prompt is expanded as a slash command. | `/docs/cli/reference/`: "agy -i "prompt" launches an interactive session with an initial prompt". `/docs/skills/`: a skill "deploy-staging makes /deploy-staging available". CL 1.5.9: the `-i` prompt "is handled like typed input", for resumed sessions. |
| 2 | Model per session; whether `/model` stays | yes | `--model <slug>` (and `--effort`) apply to that session only. `/model` saves the choice in `~/.gemini/antigravity-cli/settings.json` (key `model`, by label), and later sessions use it. | `/docs/cli/reference/`: "Flag overrides apply only to the current session and aren't saved to settings.json". `/model`: "persists across sessions". |
| 3 | `--add-dir` | yes | `--add-dir <dir>` can be repeated, and `/add-dir <path>` works inside a session. Known bugs: the shell's working directory is the first path in string order (#1132), and relative paths have problems (#598). | `/docs/cli/reference/`: "Add a directory to the workspace (repeatable)". |
| 4 | Skills and plugin, user and project scope | yes | **Skills** are `<name>/SKILL.md` with `name` and `description`. Project scope: `.agents/skills/`. User scope: `~/.gemini/config/skills/`, `~/.gemini/antigravity-cli/skills/`, `~/.agents/skills/`. **Plugins** have `plugin.json` (at the root, or in `.antigravity-plugin/` or `.gemini-plugin/`) with `skills/`, `agents/`, `rules/`, `hooks.json` and `mcp_config.json`. Install with `agy plugin install <p>@<marketplace>`, `agy plugin import gemini`, or `/plugin` → "Install from local directory". A Claude Code plugin's `"skills"` field is read. The docs pages disagree on the install folder (`~/.gemini/antigravity-cli/plugins/` vs `~/.gemini/config/plugins/`). | `/docs/skills/`, `/docs/plugins?tab=cli`, `/docs/build-plugins/`. CL 1.4.0: the `.antigravity-plugin/` folder. CL 1.3.2: `agy plugin install <plugin-name>@antigravity-plugins-official`. CL 1.5.16: "user-global skills in `~/.agents/skills`". CL 1.5.6: `agy plugin install` now installs "the skill folders that a Claude Code plugin lists". |
| 5 | PreToolUse hook that denies with a reason | yes | Hooks live in `.agents/hooks.json` or `~/.gemini/config/hooks.json`, or in a plugin's `hooks.json`. Stdin carries `toolCall.{name,args,id}`, `cwd` and `conversationId`. To deny, **exit 0** and print `{"decision":"deny","reason":"…"}`; the model sees the reason. **A non-zero exit fails open.** Tool names are agy's own (`run_command`, not `Bash`). `allow` does not approve a call (#1053). | `/docs/hooks/`: "must exit with code 0 and write a JSON response object to stdout (for example, {"decision": "deny", "reason": "..."})". "Any non-zero exit code is logged … and ignored (failing open)". #1053: the agent got "tool call denied by pre-tool hook: …". |
| 6 | SessionStart after compaction and on resume | partly | SessionStart fires for a new conversation, before the first model call. It injects context as `{"injectSteps":[{"systemMessage":{"systemMessage":"…"}}]}`. **On `/resume`: no** (open bug #1302). On `-c` or `--conversation` at launch: unknown. **After compaction: unknown.** There is no PreCompact or PostCompact event (#1317). | `/docs/hooks/`: "run once when a new conversation session starts, before the first model invocation". #1302: "SessionStart never fires". |
| 7 | Subagents: own model, fresh context, follow-up | yes, partly for the model | Agents are `.agents/agents/<name>.md` or `~/.gemini/config/agents/`, or a plugin's `agents/`. The frontmatter has `name`, `description`, `tools`, `model` and `skills`. **`model` is a tier only: `inherit`, `flash` or `pro`.** Each subagent starts with a fresh context, and several run in parallel. A finished subagent wakes on `send_message` or `@<name> <msg>` and keeps its context. | `/docs/subagents/`: "does not inherit the parent's existing conversation history"; "invoke multiple subagents concurrently"; "An idle agent automatically re-awakens … retains all context". CL 1.1.5: `model` "(such as `flash` or `pro`) … defaulting to `inherit`". |
| 8 | Pre-accept folder trust for a new worktree | yes, with caveats | Add the exact absolute path to `trustedWorkspaces` (a string array) in `~/.gemini/antigravity-cli/settings.json`. It does not cover child folders or globs (#1704), and there is no flag for it. agy rewrites settings.json at startup, so an outside write can race a running session. Open bug #2042: `agy -i` runs its first prompt while the trust dialog is still open. | `/docs/settings/`: `trustedWorkspaces`. #1704: "a folder listed by its exact path opens without it". #2042. |
| 9 | Question tool, and a hook that sees the answer | tool yes, hook no | The tool is `ask_question` (`questions[]` with `options` and `is_multi_select`). The PostToolUse input has the call and any error, **not the output**, so no hook sees the user's answer (feature request #2001). | `/docs/build-plugins/`: "PostToolUse receives the tool call and any error (not the tool output)". |
| 10 | `!` shell command | yes | A prompt that starts with `!` runs the command directly. `Ctrl+B` sends it to the background. | `/docs/cli/using/`: a leading `!` "runs terminal commands directly". CL 1.5.13: the "`!` shell mode" fix. |
| 11 | Resume a conversation | yes | `-c` / `--continue` resumes the latest conversation in this folder. `--conversation <id>`, alias `-r` / `--resume`, resumes a given one. `/resume [prefix]` works inside a session. List them with `agy conversations list`. History is per folder. | `/docs/cli/conversations/`: "run agy -c to resume the most recent conversation in the current folder". CL 1.5.16: `-r`/`--resume`. CL 1.5.19: `agy conversations list`. |
| G | GitHub: is a machine user notified in `GET /notifications` when its PR is merged? | likely yes, not stated | The author is subscribed to their own PR. A merge by someone else most likely marks the thread unread with `reason: "author"`, but no doc says so outright. This needs a **classic PAT** (App installation tokens and fine-grained PATs are not accepted) and "On GitHub" notifications turned on. By default only unread threads are returned (`all=false`). A live test would settle it. | [About notifications](https://docs.github.com/en/account-and-profile/managing-subscriptions-and-notifications-on-github/setting-up-notifications/about-notifications): auto-subscribed when you "Opened a pull request". [REST notifications](https://docs.github.com/en/rest/activity/notifications): "only support authentication using a personal access token (classic)"; `author`: "You created the thread". |

## Recommendation for an agy adapter

An agy adapter is feasible. Nothing orq relies on today is missing from agy. Two things need
work: the guard, and the subagents' models.

1. **Session command.** Use `agy --model <slug> [--add-dir <d>…] -i "/orq:task <id>"`.
   Before shipping, check by hand on one machine that an `-i` prompt starting with `/` runs
   the skill (row 1, undocumented). If it does not, use the prompt "Run the orq:task skill
   for <id>".
2. **Resume.** Keep orq's model: a fresh conversation, with the state in the task files.
   That way the adapter needs no `--conversation` and no SessionStart hook, and avoids
   #1302. `-c` exists if it is ever wanted.
3. **Trust.** Add the worktree's exact path to `trustedWorkspaces` before the session opens,
   and remove it on `orq clean`, as ADR 0001 does for Claude. This is required, not
   optional, because of #2042. Write the file atomically, and accept that a running agy
   may rewrite it.
4. **Guard.** It needs an agy mode. agy fails open on a non-zero exit, so today's
   exit-2 deny would let every call through. In agy mode, `orq guard` should read
   `toolCall.name`/`args`, map agy's tool names (`run_command`, the file tools) onto G1–G4,
   and print `{"decision":"deny","reason":…}` with exit 0. Any crash in the guard is an
   allow, so the agy mode needs tests for malformed input.
5. **Plugin.** Ship the plugin in a form agy installs: a `plugin.json` that agy reads, plus
   `skills/`, `agents/` and `hooks.json`. Try `agy plugin install` from a local directory
   on the existing Claude plugin first, since agy reads a Claude Code plugin's `skills`.
6. **Subagents.** Map orq's `model: sonnet|opus` to agy's tiers (`flash`/`pro`, or
   `inherit`), and map the `tools:` lists to agy's tool names. Everything else works:
   fresh context, parallel runs, and follow-up, which orq does not use.
7. **No change needed** for questions (orq asks in plain text and never needs a hook on an
   answer), `!` (unused), or compaction (no hook depends on it).

**Before building, run a short live check** (one session, about 30 minutes) of the three
rows the docs leave open or that carry the most risk:

- row 1: `-i` with a slash command;
- row 5: the deny JSON with exit 0, and fail-open on exit 2;
- row 8: a `trustedWorkspaces` entry for a new worktree.
