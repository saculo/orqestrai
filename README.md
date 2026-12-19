# orqestrai

An orchestrated software factory with human gates. Each task runs a playbook, chosen by
the agent or by you; two playbooks: feature (the default), triage → plan → impl → verify →
learn → ship, and research (a task that answers a question with evidence and a
recommendation, no product code), triage → research → ship. The design is in [DESIGN.md](DESIGN.md).

## What you need

Claude Code, Bun, git, `gh` (logged in to GitHub) and [herdr-core](https://github.com/herdrdev/herdr-core)
(`hc`), which keeps the task sessions. Optional: a sandbox
for the task sessions (e.g. [Fence](https://github.com/fencesandbox/fence)), a second
machine.

## Install

```bash
bun add -g orqestrai                    # the orq CLI (Bun runs it)
claude plugin marketplace add saculo/orqestrai
claude plugin install orq@orqestrai     # skills, agents and the guard hook
```

Update with `bun update -g orqestrai` and `claude plugin update orq@orqestrai`.

Then, in each project's git repository, `orq init` writes `.orqestrai/config.toml`: the
base branch (`base_branch`). Optional there: `session = "meal-prep"`, the name of the
project's Rex session and Herdr space (it wins over `herdr_session`), or `herdr_session = "meal-prep"`, the Herdr
space the project's task terminals open in, as new tabs. Without it, the space is named like
the repository's directory. A task session starts only in that space, never in another one.
Only the Herdr app creates spaces, so the space must be open with a terminal in it. If it is
not, orq starts no session and names the space; open it in the Herdr app, then run
`orq resume <id>`.

**The quality gate** (in verify and ship) runs the commands under `## Checks` in the
`AGENTS.md` nearest to each file the task's branch changed: the repository's own, or a
service's (`recipes/AGENTS.md`) in a repository of services. orq keeps no commands.

## Configure

Everything is optional and in one file, `~/.config/orqestrai/config.toml`:

```toml
server   = "http://orq.example:7400"    # several machines: where orq-server runs; default: ~/.orqestrai/orq.sock
sandbox  = "fence --"                   # task sessions start inside this command
add_dirs = ["~/shared-skills"]          # more directories for every task session
agent    = "claude"                     # the agent in task sessions: claude (default) or agy
host     = "herdr"                      # the session host when nothing else decides: herdr (default) or rex

[projects]
meal-prep = "~/Projects/meal-prep"      # name → checkout; orq new --project meal-prep

[github]
repos = { "me/my-app" = "my-app" }      # repo → project name (see GitHub issues and commands)
```

Other keys: `model` (the task session's, default `opus`), `data` (worktrees, archive and
state, default `~/.orqestrai`), `hc` (the herdr-core command, default `hc`), `rex` (the rex
command, default `rex`). `ORQ_CONFIG` names
another file. Secrets never go in this file. An
environment variable `ORQ_<KEY>` (e.g. `ORQ_SERVER`) overrides a key, except `host` and
`agent`, which no environment variable sets. A key orq does not know is an error.

- `agent`: the agent in the task sessions, `claude` or `agy`, default `claude`.
  `orq new --agent claude|agy` wins for one task. orq does not detect the agent.
- `[projects]`: a table of project name → checkout path (`~` is expanded).
  `orq new --project <name>` takes a name from it.
- `host`: the session host (`herdr` or `rex`; anything else is an error). It is the
  host of last resort: `orq new` chooses the host per task, the first that applies:
  1. `--host herdr|rex`.
  2. The terminal `orq new` runs in: a Herdr terminal (`HC_TERMINAL_ID` is set) gives
     herdr, a Rex terminal (`REX_BLOCK` or `REX_SESSION` is set) gives rex. If both or
     neither is set, this step gives nothing.
  3. `host` in this file.
  4. herdr.

  `orq new` prints one line naming the host and the agent, and why.
- A task records its host and agent. `orq resume <id>` reopens it there, with that agent.
  `orq resume --host <host>` or `--agent <agent>` reopens it with that one instead, and
  it becomes the task's record.

### One machine or several

- **One machine:** run `orq-server` with no flags, outside any sandbox. It listens on
  `~/.orqestrai/orq.sock`, and orq uses that socket by default, so you set nothing. orq
  never starts the server for you; without it, a command that needs state fails with
  "no orq-server at <path>; start it: orq-server".
- **One machine, task sessions in a sandbox:** the same. The sessions only talk to the
  socket; the sandbox must allow Unix sockets, not writes to `~/.orqestrai`.
- **Several machines:** run **orq-server** on one of them, as a container
  (`ghcr.io/saculo/orqestrai:<version>`) or the binary from the release (`orq-server-linux-x64`):

  ```bash
  orq-server --socket /run/orq/orq.sock      # same machine: server = "/run/orq/orq.sock"
  orq-server --host 10.0.0.2 --port 7400     # another: server = "http://10.0.0.2:7400"
  ```

  and set `server` on the others. In the container the state is in
  `/home/nonroot/.orqestrai`; give it a volume (`-v orq:/home/nonroot/.orqestrai`). Over TCP the server does not authenticate callers:
  listen on a private address that only your machines reach. `--host` defaults to
  `127.0.0.1`.

### Dashboard

orq-server also serves a read-only dashboard at `/` of its TCP address: the board of tasks
by step, what waits for you on top (with the whole message), and each task's files, verify
screenshots and timeline. It works on a phone too. Give the server a TCP port (next to its
socket, if it has one) and reach it only over a private network, such as Tailscale:

```bash
orq-server --socket ~/.orqestrai/orq.sock --port 7400     # 127.0.0.1:7400
```

The task files and screenshots come from copies the CLI sends to the server whenever a step
reports (`orq set-state`), so they show wherever orq-server runs.

## Rex (macOS and Linux)

Rex is a second session host. On a Rex host, a task session is a window in the
project's Rex session instead of a Herdr terminal. `orq new` uses Rex when it runs in a Rex
terminal, with `--host rex`, or with `host = "rex"` as the fallback.

1. Install orq from a checkout: `bun install`, then `ln -s "$PWD/bin/orq" ~/.local/bin/orq`.
   Add the Claude plugin as in Install.
2. Optional, in `~/.config/orqestrai/config.toml`: `host = "rex"` (only needed to make Rex
   the host outside a Rex terminal), `rex` (the rex
   command, default `rex`).
3. In the project's `.orqestrai/config.toml`, `session = "meal-prep"` names the Rex session.
   Without it, orq uses `herdr_session`, then the repository's folder name.
4. Run orq from a Claude session inside a Rex terminal, and `orq new` opens the task there. On macOS the Rex app runs the
   server, and `rex` is on the PATH in its terminals.

`orq new` opens the task's session as a window labelled `T-NNNN` in the project's Rex
session, not focused. If the Rex session does not exist, orq creates it. A window already
open for the task is left alone (orq reads the windows with `rex window ls`). `orq resume` opens it again (a task made on Rex
resumes on Rex). `orq clean` closes the task's window, in whichever Rex session holds it. If the Rex server is not reachable, orq stops, prints the
command to run by hand, and keeps the task and its worktree. Without `rex` installed, orq
prints the command too.

orq calls `rex` on the machine where it runs. On the VPS, the Rex server and the `rex` CLI
run on the VPS, and the Mac app connects to it over SSH. Run orq on the VPS: same steps.

## One VPS, many devices

Run everything on one VPS and watch it from your devices, all over Tailscale:

- **The VPS** runs Herdr and the Rex server, and orq (with orq-server, see
  "One machine or several").
- **The Mac** uses the Rex app: Add Remote Host, `ssh://` the VPS.
- **The laptop** uses Herdr.
- **The iPhone** uses the Rex iOS app.

A task opens in the session host of the terminal `orq new` runs in, and stays there: run
`orq new` in a Herdr terminal and the task is a Herdr terminal; run it in a Rex terminal
and the task is a Rex window. `orq resume` reopens it in the same host. `orq status`
shows all tasks, whatever their host. To start one task on another host, give `--host`.

## Use

In a project's git repository:

```bash
orq ls                                  # all tasks
orq show T-0001                         # one task, its links and its last events
orq resume T-0001                       # start its session again if it is not running (after a restart), in its host and agent
orq clean T-0001                        # a merged or dropped task: end its session, remove its worktree and branch
```

The sessions run the rest themselves: `orq set-state` (step, status, the question they wait
on, the playbook) and `orq create-artifact` (a task file from its template). You answer a
waiting session by typing in it. A task's PR is found by its branch.

orq keeps its files in `.orq/` in the folder it runs in: `tasks/T-NNNN/`, `worktrees/` and
`status.html`. The task session starts in that folder too. Run orq from another folder and
it sees only that folder's `.orq`.

Start a task session again with `orq resume`. It serves only tasks made by `orq new` (the
ones in `./.orq/tasks`) and needs no orq-server. It sets `ORQ_TASK`, and the guard hooks are
active only when it is set. On a Herdr host, each session runs in a herdr-core terminal
named after the task (`orq-t-0001`), which stays alive when nobody watches: `hc attach orq-t-0001` in a terminal,
or the Herdr app (desktop or phone, over SSH), shows it and lets you type. Without `hc`,
`orq resume` prints the command to run.

A project's own skills, agents and hooks go in its `.claude/` as usual. Shared ones can go
in a directory of your own, given to every task session with `add_dirs`.

**Verify** needs the app running. How to start it, locally or as a preview that something
else deploys, is written in the project's `verify-<surface>` skill (DESIGN.md §5). For
web, mobile and APIs, use [e2e](https://github.com/e2e-inc/e2e): `npx e2e init` in the
project, then its `create-verification-skill` writes the skill. Its agent steps can run on
your Claude subscription (`claudeCode` from `@e2e-dev/acp`). The machine of the task
sessions needs the browser's system libraries once (`npx playwright install-deps`, as
root). The session installs the browser itself (`npx @e2e-dev/web install chromium`); in a
sandbox, allow Playwright's download hosts: `cdn.playwright.dev`,
`playwright.download.prss.microsoft.com` and `storage.googleapis.com`.

### GitHub issues and commands (optional)

`orq watch` acts as the GitHub App "orqestrai" and posts as `orqestrai[bot]`. Run it as the
OS user `orqd`, so that no task session can read the App key. Nothing reaches the machine from
outside: no webhook, no open port, no Actions job. Every 15 s (`ORQ_WATCH_INTERVAL`) it asks
GitHub for news, with conditional requests (ETag).

**Label.** An open issue with a label that one of the project's automation files names starts
its task once. orq reads the automation files (`.orqestrai/automations/*.md`) from the repo on
GitHub (default branch), not from a checkout. The bot comments `orqestrai started the task T-NNNN.`

**Commands.** Watch reads only comments that start with `@orqestrai`, from users with write
access (admin, maintain, write). Bots and other users get no reply.

| Comment | Where | Does |
|---|---|---|
| `@orqestrai start [text]` | an issue | starts its task (the first automation's template, else the title, body and URL; your text is added). If the issue has a task: replies with its id and status |
| `@orqestrai <text>` | a task's PR (conversation or inline review comment) | sends the text, its author and the PR link to the task's session (`orq send`); resumes a stopped session first; replies `sent to T-NNNN's session` |
| `@orqestrai status` | a task's PR, or an issue with a task | replies with step, status and note |

Watch sends nothing else to the session: the other review comments (yours, CodeRabbit's) stay on
the PR. Usual flow: you and CodeRabbit comment, then you write `@orqestrai review comments`, and
the session reads the PR's comments with its own `gh`. Errors are replies: the task is MERGED or
DROPPED, send or resume failed (with the reason), or there is no task here (use `@orqestrai start`
on an issue). Each command is handled once, also after a restart. On its first run, watch starts
from now. A PR's task is found by its branch `orq/T-NNNN-...`.

**1. Create the App.** On GitHub: Settings, Developer settings, GitHub Apps, New. Uncheck
Webhook "Active". Permissions: Issues read and write, Pull requests read and write, Contents
read, Metadata read. Install it on each watched repo. Generate a private key, and put it where
only `orqd` reads it:

```sh
sudo install -o orqd -g orqd -m 600 orqestrai.pem /home/orqd/orqestrai.pem
```

**2. Settings** of the user that runs watch, `/home/orqd/.config/orqestrai/config.toml`:

```toml
[github]
app_id  = 6300115
app_key = "/home/orqd/orqestrai.pem"
repos   = { "me/my-app" = "my-app" }   # repo -> project name in the task user's [projects]

[watch]
orq = "sudo -u orq -D /home/orq/Projects/home /home/orq/.local/bin/orq"  # default: orq
```

Env: `ORQ_GITHUB_APP_ID`, `ORQ_GITHUB_APP_KEY`, `ORQ_WATCH_ORQ`, `ORQ_GITHUB_API` (default
`https://api.github.com`). A missing or unreadable key, or a bad App id, stops watch at start
with a message that names the setting.

**3. The sudoers line**, so `orqd` runs orq as the task user and nothing else (sudo 1.9.3 or
newer for `-D`):

```
orqd ALL=(orq) NOPASSWD: /home/orq/.local/bin/orq
Defaults:orqd runcwd=/home/orq/Projects/home
```

**4. The unit**, `/etc/systemd/system/orqd.service`:

```ini
[Service]
User=orqd
WorkingDirectory=/home/orqd
ExecStart=/usr/local/bin/orq watch --host rex
Restart=always
```

`orqd` has no login shell. It must reach `orq` (here `/usr/local/bin/orq`). Watch keeps its own
state in `./.orq/watch/` of its working folder. Every task action (`orq new`, `orq send`,
`orq status`) runs as the task user through `[watch] orq`, and watch removes
`ORQ_GITHUB_APP_KEY`, `GH_TOKEN` and `GITHUB_TOKEN` from the child's environment. Task files,
worktrees and sessions keep one owner, the task user. Sessions keep your own `gh` login for push,
PR and replies; they never get an App token. See ADR 0007. The machine setup itself lives in the
dotfiles repo. The label is the review: label only issues you have read.

### GitHub trigger (optional)

A label on a GitHub issue can add a task and start it. The server never runs a command and
nothing from GitHub reaches your machines directly:

```
issue labeled → Actions job → Tailscale → orq-server's trigger port → /starts stream
```

Nothing starts the tasks this trigger adds any more; use `orq watch` (GitHub issues, above).

**Who can start a task.** Every label trigger starts its task, and anyone who can add the
label can start one. The label is the review. The issue's text becomes the agent's request,
so label only issues you have read, and keep the right to label to people you trust.

**1. The server.** Give orq-server a trigger port of its own and a token in its environment.
The port serves only `POST /github/issues`, with that bearer token:

```bash
export ORQ_TRIGGER_TOKEN=$(openssl rand -hex 32)
orq-server --socket ~/.orqestrai/orq.sock --port 7400 --trigger-port 7401
```

Put the token only in the server's environment and in the repo's secrets.

**2. Tailscale.** The Actions job joins your tailnet as `tag:orq-ci` and reaches only the
trigger port. In the tailnet policy file (the server's machine has its own tag, here
`tag:orq-server`):

```json
{
  "tagOwners": {
    "tag:orq-ci": ["autogroup:admin"],
    "tag:orq-server": ["autogroup:admin"]
  },
  "grants": [
    { "src": ["tag:orq-ci"], "dst": ["tag:orq-server"], "ip": ["tcp:7401"] }
  ]
}
```

Then create an OAuth client (Settings, OAuth clients) with the scope `auth_keys` (write)
and the tag `tag:orq-ci`. Its nodes are ephemeral.

**3. The repo's secrets and variables.**

```bash
gh secret set TS_OAUTH_CLIENT_ID --repo me/my-app
gh secret set TS_OAUTH_SECRET --repo me/my-app
gh secret set ORQ_TRIGGER_TOKEN --repo me/my-app      # the same token as the server's
gh variable set ORQ_TRIGGER_URL --repo me/my-app --body "http://orq-server:7401"
```

**4. The caller**, `.github/workflows/orq.yml` in the project. It uses the reusable workflow
of this repository, pinned to a release tag; `orq-version` is the npm version of `orqestrai`
it runs (pin it too):

```yaml
name: orq
on:
  issues:
    types: [labeled]
permissions: {}
jobs:
  orq:
    if: github.event.label.name == 'orq'      # optional: skips the runs of other labels
    permissions:
      contents: read
      issues: write                           # the comment with the task id
    uses: saculo/orqestrai/.github/workflows/issue-labeled.yml@v0.11.0
    with:
      orq-version: 0.11.0
      trigger-url: ${{ vars.ORQ_TRIGGER_URL }}
    secrets:
      TS_OAUTH_CLIENT_ID: ${{ secrets.TS_OAUTH_CLIENT_ID }}
      TS_OAUTH_SECRET: ${{ secrets.TS_OAUTH_SECRET }}
      ORQ_TRIGGER_TOKEN: ${{ secrets.ORQ_TRIGGER_TOKEN }}
```

Never use `pull_request_target` for it. The job runs `orq trigger github` from npm in a
checkout of the default branch, and comments the task id on the issue with the job's own
`GITHUB_TOKEN`.

**5. An automation file**, `.orqestrai/automations/<name>.md` in the project (committed to
the default branch). The front matter says when it fires; the body is the request. The
placeholders are `{{title}}`, `{{body}}`, `{{url}}`, `{{number}}` and `{{repo}}`:

```markdown
---
provider: github
event: issue_labeled
labels: [orq]
---
Fix GitHub issue {{repo}}#{{number}}: {{title}}

{{body}}

Issue: {{url}}
```

A label that no automation names does nothing. A bad file fails the job with its name and the
reason. The first file by name that names the label is used.

A task from an issue that was already added is not added twice: the job prints
`<id> already there` and adds no comment.


### Secret files (second lock)

The guard hook blocks secret files only in task sessions. Deny rules in
`~/.claude/settings.json` are enforced by Claude Code itself, in every session:

```json
{
  "permissions": {
    "deny": [
      "Read(**/.env)", "Read(**/.env.*)", "Read(**/*.pem)", "Read(**/*.key)",
      "Read(~/.ssh/**)", "Read(**/credentials*)"
    ]
  }
}
```

## Develop

From a checkout: `bun install`, `ln -s "$PWD/bin/orq" ~/.local/bin/orq`, and
`claude --plugin-dir ./plugin`. `bun test` runs everything. A tag `v<version>` (as in
`packages/cli/package.json`, `packages/server/package.json` and
`plugin/.claude-plugin/plugin.json`) releases it: the npm package `orqestrai` (the CLI),
both compiled binaries and orq-server's image.

```
packages/core/           the state and its API, shared by the CLI and the server (not published:
                         both bundle it). By domain area, with ports and adapters
                         (see DESIGN.md, Ports and adapters). TypeScript, Effect 4, Bun
packages/cli/            orq, the CLI (npm `orqestrai`). Mechanics only. src/main.ts starts it;
                         templates/: task files, `orq create-artifact <id> <NAME>` writes one
packages/server/         orq-server: the state over HTTP, and the dashboard (src/dashboard/)
bin/orq                  runs the CLI from a checkout
test/                    CLI, server, guard and plugin tests (bun test)
plugin/                  the Claude Code plugin `orq`:
  skills/workflow/       task (the base: playbook, records, gates), playbook-feature,
                         playbook-research, triage, research, plan, impl, verify, learn, ship (steps), grill
                         (how they ask questions), git (branch, staging, commit, push)
  skills/modeling/       problem-class, consistency-unit, context-distilling: tools that
                         plan and grill load on signals
  skills/principles/     short principles that steps load; test-behavior has GUIDELINES.md
  agents/                researcher (neutral code research), implementer (one task, test
                         first), verifier (drives the app, never reads code), reviewer
  hooks/                 the guard hook (`orq guard`)
packages/cli/src/guard/  `orq guard`: guards G1–G4 for task sessions (PreToolUse hook)
```

## Credits

Ideas from firstmate, super-board, humanlayer, pstack, shipwright and mattpocock/skills
(see DESIGN.md §10). The principle skills are adapted from
[pstack](https://github.com/cursor/plugins/tree/main/pstack) (MIT © 2026 Lauren Tan).
