---
id: T-0022
---

# Research: how orq picks the session host and the harness

Questions were asked without the request, so the findings describe the code as it is.

## Host and harness come only from settings and ORQ_* env vars, once per process

**Question:** How does `orq new` decide which session host (hc / Rex) and harness (claude / agy)
a task session uses?

`loadSettings()` copies the settings file into env vars before the CLI starts, without
overwriting a variable that is already set (`??=`). `OrqConfig` reads `ORQ_SESSION_HOST`
(`herdr` | `rex`, default `herdr`) and `ORQ_AGENT` (`claude` | `agy`, default `claude`).
`cli.ts` builds one `HostLayer` and one `HarnessLayer` from them for every command. Order today:
env var > settings file > default. No flag, no per-project or per-task setting.

**Evidence:**
- `packages/core/src/config/settings.ts:21-24`: `CHOICES` maps `agent`→`ORQ_AGENT`, `host`→`ORQ_SESSION_HOST`.
- `packages/core/src/config/settings.ts:83`: `process.env[name] ??= value`, a set variable wins.
- `packages/core/src/config/config.ts:106,123`: the Literals with defaults `herdr`, `claude`.
- `packages/cli/src/cli.ts:173-192`: `HarnessLayer`, `HostLayer`, `SessionLayer`.
- `packages/cli/src/cli.ts:56-70`: `new` takes `--project`, `--playbook`, `request` only.

**Tests:** `test/config.test.ts:57,64,98-114`; `test/herdr.test.ts` (agent via settings, B4/B5);
`test/rex.test.ts` (`host = "rex"`, B7 without host means hc); `test/rex-host.test.ts`.

## orq resume re-reads host and harness from config; nothing is stored per task

**Question:** How does `orq resume` work, and what is stored per task about host and agent?

`resume` gets the task from the TaskStore, checks the worktree, and calls `openSession` with
the same config-built layers. STATE holds `project, task, playbook, step, status, note,
worktree, branch` and the request; the Task record has `repo, worktree, type`. Neither has a
host or an agent. So a task resumed under another config opens in the other host.

**Evidence:**
- `packages/cli/src/cli.ts:72-82`: `resume`, no host or agent read from the task.
- `packages/core/src/tasks/state.ts:5-19`: STATE fields.
- `packages/core/src/tasks/domain.ts:28-35`: Task schema.

**Tests:** none for `orq resume`.

## orq status reads STATE files, never a host

**Question:** How does `orq status` find the sessions of tasks?

It lists `<orqHome>/tasks/*/STATE` and prints rows. It imports no session or host module, so
it already shows every task whatever host it runs in.

**Evidence:** `packages/cli/src/status.ts:14-40,90-95`.

**Tests:** `test/status.test.ts`, `test/launch-and-status.test.ts:106-135`.

## orq new prints the task line, then the host's message

**Question:** What does `orq new` print?

Line 1: `<id>  <worktree>` before the session opens. Line 2: what `host.open` returns, e.g.
`started orq-t-NNNN in herdr-core (hc attach orq-t-NNNN)` or `started <id> in Rex session
<space>`, or a hand command when the binary is missing. Nothing says why that host or harness.

**Evidence:** `packages/cli/src/cli.ts:66,68`; `packages/core/src/sessions/adapters/hc/hc.ts:98-128`;
`packages/core/src/sessions/adapters/rex/rex.ts:182-223`.

**Tests:** `test/new.test.ts:55-80`, `test/herdr.test.ts`, `test/rex.test.ts`.

## No code reads the terminal's or agent's environment markers

**Question:** Does any code read `HC_TERMINAL_ID`, `REX_BLOCK`, `REX_SERVER`, `CLAUDECODE`?

No. The only mention of `HC_TERMINAL_ID` is the hc adapter unsetting it for the child
(`env -u HC_TERMINAL_ID`), so the task terminal is not a child of orq's terminal.

**Evidence:** `packages/core/src/sessions/adapters/hc/hc.ts:20-29`; the `process.env` reads in
`packages/` are only in `guard/main.ts:17-20` and `settings.ts:78,83`.

**Tests:** `test/herdr.test.ts:48,172` (sets `HC_TERMINAL_ID=t9`, checks it is not passed on).

## This machine: inside Herdr and Claude Code the markers are set

Checked live in this task session (names only): `HC_TERMINAL_ID`, `HC_TERMINAL_SOCKET`,
`HC_SCOPE`; `CLAUDECODE`, `CLAUDE_CODE_*`, `AI_AGENT` (value starts with `claude-code_`).
No `REX_*`. `agy` and `hc` are installed; `rex` is not.

## README documents host and rex, not agent or [projects]

README Configure (README.md:38-58) names `server, sandbox, add_dirs, [github] repos, model,
data, hc, host, rex, home`. Missing: `agent` (claude | agy, default claude) and `[projects]`
(project name → checkout path). README "Rex" (README.md:95-118) says the Mac app connects
to a VPS Rex server over SSH; the README never mentions a laptop or the iPhone (the Herdr app
"desktop or phone, over SSH", README.md:136-138).

## agy's environment marker is not documented

`docs/research/agy.md` was written from docs only (agy not run) and names no env var agy sets.
`agy --help` says nothing about it.

## Open

- Which env var agy sets in the shells it starts: needs a live agy session (agy is installed here).
- Rex env vars: a web search confirms `REX_BLOCK` and `REX_SESSION` (set for agents in Rex
  blocks); nothing found for `REX_SERVER`. The Rex docs (superlogical.com) could not be fetched
  from here (proxy refused), and `rex` is not installed here.
- How the Rex iOS app reaches a remote rex server (SSH, or `rex server start --tailscale`): not
  confirmed, same reason.
