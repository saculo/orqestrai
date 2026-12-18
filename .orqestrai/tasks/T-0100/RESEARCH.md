---
id: T-0100
---

# Research: orq's root folder, settings, and docs

Questions were asked without the request, so the findings describe the code as it is.

## orq's root is ORQ_HOME, else ~/.orq; three commands read it

**Question:** How is `orqHome` (env ORQ_HOME) resolved, and which code reads it?

`orqHome` is `ORQ_HOME`, default `~/.orq`, made absolute. `orq new` puts the task folder
(`tasks/T-NNNN/STATE`, `SESSION`) and the worktree (`worktrees/<project>/T-NNNN-<slug>`)
under it. `orq resume` reads the task folder. `orq status` lists `tasks/` and writes
`status.html` there. Nothing else reads it.

**Evidence:**
- `packages/core/src/config/config.ts:27-31`: `Config.String("ORQ_HOME")`, default `join(homedir(), ".orq")`, then `resolve`.
- `packages/cli/src/new.ts:50,59,63,70`: tasks dir, worktree path, STATE path.
- `packages/cli/src/resume.ts:18-19,40`: task folder and STATE path.
- `packages/cli/src/status.ts:24-39,44-45`: lists tasks; writes `status.html`.

**Tests:** `test/new.test.ts`, `test/status.test.ts`, `test/resume.test.ts`.

## The settings file maps keys to env variables; a set variable wins; ORQ_HOME has no key

**Question:** How does the settings file map keys to env variables, with what precedence, and
how is the home repo resolved?

The file is `$ORQ_CONFIG`, else `$XDG_CONFIG_HOME/orqestrai/config.toml` (default
`~/.config`). Each key in `KEYS` is copied to its variable with `??=`, so a variable already
set wins over the file; the default in `config.ts` applies when neither is set. `~/` is
expanded for paths. An unknown key is an error. The home repo is `ORQ_HOME_REPO` (key `home`),
default `~/Projects/home`, not made absolute. ORQ_HOME has no key.

**Evidence:**
- `packages/core/src/config/settings.ts:11-20`: `KEYS` (server, sandbox, model, data, hc, rex, home).
- `packages/core/src/config/settings.ts:28-31`: `~/` expansion.
- `packages/core/src/config/settings.ts:79-93`: `loadSettings`, `??=` for all but host and agent.
- `packages/core/src/config/config.ts:33`: `homeRepo`, default `~/Projects/home`.

**Tests:** `test/config.test.ts:46-88` (file values, env wins, defaults, unknown key).

## Every test and the verify-cli skill use a temp ORQ_HOME

**Question:** Which tests set ORQ_HOME or depend on the default, and how do they isolate it?

All tests that touch the root set `ORQ_HOME` to a `mkdtemp` folder, and set `ORQ_CONFIG` to a
temp file. None depends on the real `~/.orq`. `test/config.test.ts:81` expects the home repo
default `homedir()/Projects/home`. The verify-cli skill exports `ORQ_HOME=$T/home`.

**Evidence:**
- `test/new.test.ts:37,49-50`, `test/status.test.ts:17,58-59`, `test/launch-and-status.test.ts:25,38`.
- `.claude/skills/verify-cli/SKILL.md:20-31`.

**Tests:** these are the tests.

## Docs name ~/.orq in README, docs/state.md, GLOSSARY, two ADRs and one help string

**Question:** Where do docs mention `~/.orq` or `/home/orq/.orq` paths?

**Evidence:**
- `README.md:175`: `~/.orq/tasks`.
- `GLOSSARY.md:15-16`: Home repo entry ("orq's `~/.orq` folder"), STATE entry.
- `docs/state.md:3,14,30,36`: STATE path, the example `worktree: /home/orq/.orq/...`, worktree path, task numbers.
- `docs/adr/0005-...md:13,28`, `docs/adr/0006-...md:18`.
- `packages/cli/src/cli.ts:151`: `--html` help "write ~/.orq/status.html".
- Code comments: `config.ts:27`, `settings.ts:18`.
- Old task files under `.orqestrai/tasks/` also mention it.

**Tests:** none for docs.

## Nothing depends on the root being ~/.orq

**Question:** How is ORQ_STATE set for the task session, and does anything depend on the root path?

The claude and agy harnesses put `ORQ_TASK=<id> ORQ_STATE=<orqHome>/tasks/<id>/STATE` in the
session command and pass the worktree with `--add-dir`. Trust goes to the home repo, not the
worktree. The sandbox only prefixes the command. No plugin file has a `.orq` path.

**Evidence:**
- `packages/core/src/sessions/adapters/claude-code/harness.ts:15-19,26`.
- `packages/core/src/sessions/adapters/agy/harness.ts:16,22`.
- `packages/core/src/sessions/adapters/sandbox-prefix/sandbox.ts:6`.

**Tests:** `test/herdr.test.ts:114`, `test/rex.test.ts:108`, `test/launch-and-status.test.ts:101` (paths from the temp root).

## Open

- The Fence config lives outside the repo (dotfiles); not read.
