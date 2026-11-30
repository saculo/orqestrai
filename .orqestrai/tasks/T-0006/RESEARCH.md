---
id: T-0006
---

# Research: task sessions, the state store, GitHub access, lint and code conventions

Questions were asked without the request, so the findings describe the code as it is.
Two researchers answered; their line numbers were wrong, so the citations below were
checked again by hand.

## One function builds the session command and runs it in an hc terminal

**Question:** How does orq start, resume and talk to a task session today?

`orq start` (`startTask`) and `orq resume` both end in `openSession`. `sessionCommand`
builds one argv: the sandbox words, then `env ORQ_TASK=… ORQ_WORKTREE=… ORQ_BASE=… ORQ_DATA=…`,
then `claude --model <model> --add-dir=<dir>… /orq:task <id>`. `openSession` first pre-trusts
the worktree, then runs `hc ls --json`; no `hc` (exit 127) returns the command to run by hand.
A live terminal `orq-<id>` is left running (and labelled with the space if it has no label);
otherwise `hc run --bg --outlive-parent --name orq-<id> --label herdr.space=<label> --cwd
<worktree> -- <argv>`. `closeSession` (`orq clean`) does `hc kill` and `hc rm`. orq never types
into a session.

**Evidence:**
- `packages/cli/src/herdr.ts:13`: `sessionCommand`; `:28` `"claude"`; `:34` `--add-dir=`; `:35` `/orq:task ${id}`
- `packages/cli/src/herdr.ts:127`: `openSession`; `:166` `closeSession`
- `packages/cli/src/task.ts:77,100`: `startTask` calls `openSession`
- `packages/cli/src/cli.ts:90`: `resume` calls `openSession`; `:146` `clean` calls `closeSession`
- `packages/cli/src/watch.ts:32`: `orq watch` starts tasks through `startTask`

**Tests:** `test/herdr.test.ts` (a fake `hc` script via `ORQ_HC`, asserts the exact hc calls),
`test/orq.test.ts` (the hand command, `--add-dir`), `test/config.test.ts` (sandbox, model,
add_dirs reach the command), `test/watch.test.ts`.

## Claude Code is known in five places

**Question:** Where does code depend on Claude Code specifically?

- The command line: the `claude` binary, `--model`, `--add-dir=`, and the prompt `/orq:task <id>`
  (`packages/cli/src/herdr.ts:28-35`). The model default is `opus` (`packages/core/src/config.ts:20`).
- Pre-trust: `trust`/`untrust` edit `projects[<worktree>].hasTrustDialogAccepted` in
  `$CLAUDE_CONFIG_DIR/.claude.json` or `~/.claude.json` (`packages/cli/src/trust/index.ts:10,48,58`);
  called from `openSession` and `clean` (`packages/cli/src/clean.ts:81`).
- The guard: `orq guard` reads Claude Code's PreToolUse hook JSON (`tool_name`, `tool_input`,
  `cwd`) and exits 2 to block (`packages/cli/src/guard/main.ts`); the rules are plain TS in
  `packages/cli/src/guard/decide.ts` with the branch lookup injected.
- The plugin: `plugin/hooks/hooks.json` (PreToolUse runs `orq guard`), `plugin/.claude-plugin/`,
  the skills and agents. `orq` prints `claude plugin install orq@orqestrai` (`packages/cli/src/cli.ts`).
- Tests redirect `CLAUDE_CONFIG_DIR` to a temp directory (`test/orq.ts`).

No Claude session ids or `--resume` are used anywhere.

## The sandbox is a command prefix and nothing else

**Question:** How is the sandbox (Fence) used today?

`sandbox` (`ORQ_SANDBOX`, default empty, e.g. `"fence --"`) is split on whitespace and put in
front of the session argv. The only other Fence knowledge is in the hc call: Fence replaces
`XDG_RUNTIME_DIR`, so orq inside a session passes `HC_SOCKET=$HC_TERMINAL_SOCKET` unless
`HC_SOCKET` is set, and always unsets `HC_TERMINAL_ID`.

**Evidence:**
- `packages/core/src/config.ts:15-16`: the `sandbox` setting
- `packages/cli/src/herdr.ts:47-53`: the socket hand-over and its comment

**Tests:** `test/orq.test.ts` (sandbox prefix), `test/config.test.ts` (`fence --`),
`test/herdr.test.ts` (socket pass-through).

## Only herdr.ts runs hc; the server never does

**Question:** Which other places call hc/herdr?

`clean`, `resume`, `start` and `watch` reach `hc` only through `herdr.ts`. The server only shows
the text "hc attach orq-<id>" in `TaskPanel.tsx`. The space name comes from `herdr_session` in
`.orqestrai/config.toml` (`packages/cli/src/git.ts`), `hc` from `ORQ_HC` (`packages/core/src/config.ts:14`).

**Tests:** as above; many tests set `ORQ_HC=orq-test-no-hc` to take the "no hc" branch.

## Config, Db and Starts are Effect services; sessions, hc, trust and git are plain functions

**Question:** How are these pieces wired with Effect, and how are they tested?

`OrqConfig`, `Db` and `Starts` are `Context.Service` classes with a `layer`. `openSession`,
`closeSession`, `trust`, the git helpers and `run`/`exec` (`packages/core/src/proc.ts:13,26`) are
plain Effect-returning functions imported directly; `herdr.ts:53` and `trust/index.ts:10` read
`process.env` at the call. Tests are black-box: they run the real `orq` and `orq-server`
processes (`test/orq.ts`, `test/server.ts`) and fake outside programs with scripts (`hc` via
`ORQ_HC`, `gh` on `PATH`). No test swaps a layer in process.

## The state store is already one interface with two implementations

**Question:** How is task state stored and accessed today?

`Db` (`packages/core/src/db.ts:36`) is a `Context.Service` with 17 operations (create, start,
unstart, addFromIssue, remove, get, list, events, links, findLink, now, fileSums, file,
setState, link, setType, putFiles). `Db.layer` (`db.ts:82`) implements it with SQL over
SQLite and also holds rules (`githubIssueProblem` at `db.ts:28`, file limits, hashing).
`Remote` (`packages/core/src/remote.ts:62`) implements the same interface over orq-server's
HttpApi (`packages/core/src/api.ts`, which mirrors `Db` one to one). `State`
(`packages/core/src/state.ts`) picks `Remote` when `ORQ_SERVER` is set, else `Direct`; the
server always uses `Direct` (`packages/server/src/server.ts:104`).

**Tests:** `test/remote.test.ts`, `test/backlog.test.ts`, `test/starts.test.ts`; no unit test
of `Db.layer` in isolation.

## Two CLI modules call the server with a bare fetch

**Question:** Which modules use Db, and do any reach past it?

No module outside `db.ts`/`sqlite.ts` uses SQL. `orq watch` opens `GET /starts` with `fetch` and
repeats the socket-or-URL logic of `remote.ts` (`packages/cli/src/watch.ts:23`); `orq trigger
github` POSTs to `ORQ_TRIGGER_URL` (`packages/cli/src/trigger.ts:32`).

## GitHub is the gh CLI, called directly

**Question:** How is GitHub accessed?

`viewPr` runs `gh pr view … --json url,state,headRefOid` through `run`
(`packages/cli/src/pr.ts:19`); `prOf`/`syncMerged` record the `gh-pr` link and MERGED through
`Db`. No GitHub API client exists. The label trigger is a GitHub Actions job that POSTs to
orq-server; the server never calls GitHub.

**Tests:** `test/clean.test.ts` (fake `gh` on `PATH`), `test/trigger.test.ts`, `test/automations.test.ts`.

## Lint is Biome's recommended preset; nothing checks architecture

**Question:** What is the lint/format setup, and how may packages import each other?

`biome.json`: recommended preset, no custom rules, no plugins. `tsconfig.json`: `strict`,
`noUncheckedIndexedAccess`, `noImplicitOverride`. CI (`.github/workflows/ci.yml:41-45`) warns
(does not fail) for a source file over 150 lines. `cli` and `server` import `@orqestrai/core/<file>.ts`;
nothing stops `core` importing `cli`, or `cli` importing `server`.

## The code follows conventions that are written nowhere

**Question:** What conventions does the code follow, and are any written down?

One error type, `OrqError` (`packages/core/src/domain.ts:68`), for every failure; `Effect.gen`
as the main style; `Schema` at boundaries; services as `Context.Service` with a static `layer`;
a header comment on each file; kebab-case files; explicit `.ts` imports; black-box process tests
(`.orqestrai/testing.md`). The only written code rule is the ~150-line budget (DESIGN.md
principle 6, which speaks of skills; CI applies it to code). DESIGN.md "Harnesses" says Claude
Code only for now, pi later, and the guard's decision logic stays plain TS for that reason.

## The reference repo's CODING_STANDARDS.md

mattpocock/course-video-manager `CODING_STANDARDS.md` (read via `gh api`, 422 lines). General
rules that fit this repo: Effects are yielded/returned, never dropped; failures stay in Effect
(no try/catch in generators, tagged errors); run Effects only at a boundary; read config at the
edge; a switch over a union names every member; complexity limit; throw `Error`s only; no
floating promises; scrutinise optional parameters; every `any` and `as` is a leak; deep modules;
global APIs (`process.env`, `fetch`, `Date`, `console`) have one owner; accept dependencies;
test behavior, mock only at system boundaries. Most of it is app-specific (Course Versions,
action menus, recorder, React Router). It enforces rules with type-aware oxlint, custom lint
rules, dependency-cruiser and shrink-only baselines.

## Open

- none
