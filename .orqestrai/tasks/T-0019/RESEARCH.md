---
id: T-0019
---

# Research: how orq starts task sessions, settings, and task ids

Questions were asked without the request, so the findings describe the code as it is.

## `orq new` starts the session through a SessionHost port with one adapter, hc

**Question:** How does `orq new` start a task session today?

`orq new` makes the task folder, worktree and STATE file (`newTask`), prints `<id>  <worktree>`,
then calls `openSession`. That trusts the home repo for the harness, builds the harness argv
(`env ORQ_TASK=<id> ORQ_STATE=<path> claude --model … --add-dir=<worktree> "/orq:<playbook> <id>"`,
or the agy form), puts the sandbox prefix in front, and hands it to `SessionHost.open`. The hc
adapter runs `hc run --bg --outlive-parent --name orq-t-NNNN --label herdr.space=<label> --cwd <home repo> -- <argv>`.
The session runs in the home repo, not the worktree.

**Evidence:**
- `packages/cli/src/cli.ts:55-68`: the `new` command; prints before opening the session.
- `packages/core/src/sessions/session.ts:9-15`: `openSession` = trust, then `host.open({id, cwd, space, argv})`.
- `packages/core/src/sessions/adapters/claude-code/harness.ts:15-25`, `adapters/agy/harness.ts:14-23`: the argv; ORQ_TASK and ORQ_STATE are set with `env` inside the argv.
- `packages/core/src/sessions/adapters/hc/hc.ts:113-124`: the `hc run` call.
- `packages/cli/src/cli.ts:173-183`: `AppLayer` wires `HcSessionHost` unconditionally.

**Tests:** `test/herdr.test.ts`, `test/new.test.ts`, `test/launch-and-status.test.ts`.

## The session host is a port (`open`, `close`); hc is called only in its adapter

**Question:** Is the session host an abstraction, and where is hc called?

`SessionHost` has `open(session)` (start, or return how to start by hand; a running session is
left alone) and `close(id)`. `HcSessionHost` is the only adapter. Its callers are `orq new`,
`orq resume` (open) and `orq clean` (close). The port's types still carry Herdr words
(`SpaceNotOpen`, `space`). The dashboard only shows the text `hc attach orq-<id>`.

**Evidence:**
- `packages/core/src/sessions/host.ts:7-11, 21-29`: `SpaceNotOpen`, `SessionHost`.
- `packages/core/src/sessions/adapters/hc/hc.ts:143-150`: `HcSessionHost`.
- `packages/cli/src/cli.ts:67, 79, 150`: new, resume, clean.
- `packages/server/src/dashboard/components/TaskPanel.tsx:73`: the `hc attach` hint.

**Tests:** `test/herdr.test.ts`.

## The project's space is `herdr_session` or the checkout's name; a closed space fails, a missing hc prints the hand command

**Question:** How is the Herdr space chosen, and what happens when it is not open or hc fails?

`projectSpace` reads `herdr_session` from `<checkout>/.orqestrai/config.toml`, else the
checkout's directory name. The adapter needs a live terminal in that space; none gives
`SpaceNotOpen` ("no session started, Herdr space X is not open; open it in the Herdr app, or
start the session by hand: cd … && …"), a non-zero exit, and the task and worktree stay.
hc not installed (exit 127) returns the hand command with exit 0. Other hc failures become
`OrqError("<what>: <hc message>")`. A session already running is left alone.

**Evidence:**
- `packages/cli/src/git.ts:13-16, 31-32`: `ProjectConfig`, `projectSpace`.
- `packages/core/src/sessions/adapters/hc/hc.ts:32-42, 84-111, 126`: errors, space lookup, already running, 127.
- `packages/cli/src/cli.ts:187-188`: errors printed as `orq: <message>`, non-zero exit.

**Tests:** `test/herdr.test.ts` B7 (`:153-164`), hc failures (`:198-221`), `herdr_session` (`:180-196`).

## Settings: a user file turned into ORQ_* variables; the home repo defaults to ~/Projects/home

**Question:** How are settings read, which exist, and are there Linux-only paths?

`loadSettings` reads `$ORQ_CONFIG` / `$XDG_CONFIG_HOME/orqestrai/config.toml` /
`~/.config/orqestrai/config.toml` and sets `ORQ_*` variables not already set. Keys: `server`,
`sandbox`, `model`, `data`, `hc`, `home`, `add_dirs`, `agent` (claude | agy), `[projects]`,
`[github] repos`. Unknown keys are an error. `~/` is expanded. Defaults are built from
`homedir()`: home repo `~/Projects/home`, orq home `~/.orq`, data `~/.orqestrai`. No literal
`/home/orq` in `packages/` or `test/`; it appears only in docs and the verify-cli skill.

**Evidence:**
- `packages/core/src/config/settings.ts:10-38, 70-81`.
- `packages/core/src/config/config.ts:9-53`; home repo at `:29`.
- `.claude/skills/verify-cli/SKILL.md:35`, `docs/state.md:14`, `docs/adr/0005-…:10`, `GLOSSARY.md:12`: `/home/orq` or `~/Projects/home` in docs.

**Tests:** `test/config.test.ts`.

## hc is faked with a logging bash script pointed to by ORQ_HC

**Question:** How are hc interactions tested?

Each test file writes a fake `hc` into a temp dir and sets `ORQ_HC` to it (not PATH). It
logs every call to `$FAKE_HC_DIR/log`, answers `ls`/`get` from JSON files, and can be made to
fail. "hc not installed" is `ORQ_HC=orq-test-no-hc`. Tests run the real `orq` as a process.
The verify-cli skill documents the same setup.

**Evidence:**
- `test/herdr.test.ts:21-35, 49, 63-83, 100-101`.
- `test/launch-and-status.test.ts:6-12, 42`.
- `.claude/skills/verify-cli/SKILL.md` §2, §4.

## Task numbers start at T-0019

**Question:** How are new task ids numbered?

`FIRST = 19`; the next id is the highest `T-<n>` folder plus one (plus a skip on a clash).

**Evidence:**
- `packages/core/src/tasks/state.ts:63-69`; `packages/cli/src/new.ts:21-36`.
- `.claude/skills/verify-cli/SKILL.md:66`: "numbers start at T-0019".

## README names only herdr-core as the session host

**Question:** What does README.md say about installing orq and session hosts?

Requirements list herdr-core (`hc`). Install is `bun add -g orqestrai` plus the plugin;
`## Develop` shows install from a checkout (`bun install`, symlink `bin/orq`). `## Configure`
describes the Herdr space rule.

**Evidence:** `README.md:8-36, 51, 106-110, 247`.

## Open

- The Rex docs (superlogical.com) could not be fetched from this machine; Rex facts come from
  REQUEST.md only: whether rex has a command to close a window, the `rex ls --json` shape, and
  how the CLI reaches a server on Linux are not confirmed.
- `rex` is not installed on this VPS.
