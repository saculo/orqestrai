---
id: T-0006
status: approved
risk: high
---

# Core by domain area with Harness, Sandbox, SessionHost and TaskStore ports; orq always through orq-server; CODING_STANDARDS.md checked by Biome

## Open decisions
none

## Decisions
- Q13 Layout: the user wants core divided by domain area, not one ports/ and one adapters/ folder; asked again as Q16. The user asked what it means that the orq-server client is a state store; asked again as Q17.
- Q14 Seams: unclear to the user; asked again as Q18.
- Q15 Live check: manual, by the user at the PR. No test and no agent opens a real session.
- Q16 Layout: core divided by domain area: `tasks/` (task model, storage port and adapters), `sessions/` (Harness, Sandbox, SessionHost ports and their adapters), `config/` (the only owner of `process.env`). Each area has its own `adapters/`; only an adapter or a program's entry imports one.
- Q17 Task state: the user wants a port only on the server's storage (SQLite now; Postgres, Neon later), as if there is always a server. That conflicts with the approved brief (no user-visible change: today `orq` works without a server). Asked as Q19.
- Q18 Tests: no new tests for the refactor. Testing Biome's config is not worth it; the existing black-box tests (fake `hc`, temp Claude config, never the real programs) are the proof that nothing changed. (The new behavior of Q19/Q20 gets its tests: B2, B3.)
- Q19 No-server mode: dropped. `orq` always uses orq-server; only orq-server has the storage port (TaskStore, SQLite adapter; Postgres or Neon later). BRIEF.md updated to say so. The CLI tests that ran without a server start one; their setup changes, what they assert does not.
- Q20 No `server` set: `server` defaults to the socket `<data>/orq.sock`; `orq-server` with no `--socket`/`--port` listens there. Nothing answers: `orq` fails "no orq-server at <path>; start it: orq-server". `orq` never starts the server itself.
- Q21 Approve SPEC.md: yes.
- Port shapes (decided, reversible; YAGNI, only what today's code calls):
  - Harness: `command(task) -> argv` (env words, `claude`, flags, prompt), `trust(worktree)`,
    `untrust(worktree)`. Adapter: Claude Code. The guard's reading of the hook JSON becomes a plain
    function in the Claude Code adapter (`orq guard` stays without Effect, for its start time).
  - Sandbox: `wrap(argv) -> argv`. Adapter: the command prefix from the `sandbox` setting (Fence).
  - SessionHost: `open(session) -> message`, failing with SpaceNotOpen; `close(id) -> message`.
    Adapter: hc. The Herdr space, the hand command and hc's socket hand-over stay inside it.
  - TaskStore: today's 17 `Db` operations, unchanged. Only orq-server uses it.
- Global owners: `process.env` in `config/` and `orq guard`'s entry; `console` in the program
  entries (`orq`'s `cli.ts`/`main.ts`, the guard, `orq-server`'s `main.ts`); `fetch` in the CLI's
  orq-server client (which also takes `orq watch`'s start stream, ending the copy of the
  socket-or-URL logic) and `orq trigger github`; `Date` through Effect's `Clock`/`DateTime`, where
  lint can check it, else a review rule.
- Lint (trial run of Biome 2.5 rules on today's code: 41 hits, all to fix): noExplicitAny,
  noUnsafeTypeAssertion, noNonNullAssertion, noFloatingPromises, noMisusedPromises,
  useExhaustiveSwitchCases, noExcessiveCognitiveComplexity (default 15), noProcessEnv, noConsole,
  useThrowOnlyError, noImportCycles, noRestrictedImports (adapters only from entries and
  adapters). Owners are config `overrides`, not suppression comments.

## Acceptance criteria
- **AC1** Every command and endpoint behaves as before, except the no-server mode: the existing
  tests pass with their assertions unchanged (only their setup starts an orq-server).
- **AC2** With no `server` setting, `orq` reaches orq-server at `<data>/orq.sock`, and
  `orq-server` started with no `--socket` and no `--port` listens there.
- **AC3** With no orq-server answering, a command that needs task state exits non-zero with
  "no orq-server at <path>; start it: orq-server", and `orq` creates no state file. `orq init`,
  `orq create-artifact` and `orq guard` still work with no server.
- **AC4** Core is divided into `tasks/`, `sessions/` and `config/`. Harness, Sandbox, SessionHost
  and TaskStore are ports, each with one adapter (Claude Code, command prefix, hc, SQLite). Lint
  fails when code other than an adapter or a program's entry imports an adapter.
- **AC5** `CODING_STANDARDS.md` states the rules of Q10/Q11 in plain ASD-STE100 English, in the
  project's own words; each rule says whether lint checks it (and with which rule) or review
  does. `AGENTS.md` links it.
- **AC6** `bun run check`, `bunx biome ci .` and `bun test` pass with the new rules on all code,
  with no suppression comments and no ignore list.
- **AC7** DESIGN.md, README.md and GLOSSARY.md describe the ports and the always-a-server setup;
  nothing in them describes the no-server mode.

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| every existing command and endpoint | n/a | a refactor: each keeps its class and behavior (Q7) |
| `orq` reaching orq-server by default (AC2, AC3) | integration | the hard part is between `orq` and `orq-server`: where to find it and what the user sees when it is not there |

## Seams
- The `orq` and `orq-server` programs, run as processes (`test/orq.ts`, `test/server.ts`): every
  behavior test. A fake `hc` (`ORQ_HC`), a fake `gh` on `PATH`, a temp `CLAUDE_CONFIG_DIR`.
  No new seam (Q18).

## Behaviors
- **B1 (AC1)** Every command and endpoint keeps its behavior.
  Given the existing test files, with setup that starts an orq-server on the test's data. When
  `bun test` runs. Then every test passes, and `git diff main -- test/` changes only setup and
  helpers, no assertion.
  Level: integration. Seam: the programs. Pattern: none.
- **B2 (AC2)** One machine needs no `server` setting.
  Given `orq-server` started with only `ORQ_DATA` set. When `orq new` and then `orq ls` run with
  the same `ORQ_DATA` and no `server`. Then `<data>/orq.sock` exists and `orq ls` lists the new task.
  Level: integration. Seam: the programs. Pattern: none.
- **B3 (AC3)** Without a running orq-server, `orq` says how to start it.
  Given an empty `ORQ_DATA` and no orq-server. When `orq ls` runs. Then it exits non-zero, stderr
  says "no orq-server at <data>/orq.sock; start it: orq-server", and `<data>/state.db` does not
  exist.
  Level: integration. Seam: the programs. Pattern: expected no-op (paired with B2).

## Design
- **Core layout (Q16):**
  - `core/src/config/`: `config.ts`, `settings.ts`; `server` defaults to `<data>/orq.sock` here.
  - `core/src/tasks/`: the task model (`domain.ts`), `store.ts` (the TaskStore port, renamed from
    `Db`), `api.ts` (the HTTP contract), `client.ts` (the CLI's orq-server client: the same
    operations over HTTP, plus the start stream), `adapters/sqlite/` (the store, `sqlite.ts`,
    `migrations/`). The rules now inside the SQLite store (`githubIssueProblem`, the file limits,
    the hashing) move into `tasks/`, so another storage adapter does not copy them.
  - `core/src/sessions/`: `harness.ts`, `sandbox.ts`, `host.ts` (the ports), `session.ts` (open and
    close a task's session through the three ports; today's `openSession`/`closeSession`),
    `adapters/claude-code/` (command, trust, hook input), `adapters/sandbox-prefix/`, `adapters/hc/`.
  - `core/src/proc.ts` stays shared: git and `gh` stay plain code.
- **The orq-server client is not a TaskStore adapter** (Q19): it is how `orq` talks to its own
  server, like git or `gh`. The CLI's commands use it; only orq-server uses TaskStore.
- **Composition:** `orq`'s entry provides the session adapters and the orq-server client;
  `orq-server`'s entry provides the SQLite TaskStore. Nothing else picks an adapter.
- **Error for a missing server (Q20):** the client turns "cannot connect" into the AC3 message; any
  other server failure keeps today's "orq server: …" message.
- Messages, flags, setting keys and env names stay as they are (AC1); "hc attach …" text stays in
  the hc adapter.

## Tasks
### Wave 1
- **W1.1** Divide core into `config/`, `tasks/`, `sessions/` (empty for now); rename `Db` to
  `TaskStore`; move the SQLite store, `sqlite.ts` and migrations into `tasks/adapters/sqlite/`;
  move the rules out of the store into `tasks/`; update every import in cli, server and test.
  Touches: `packages/core/src/**`, the importers in `packages/cli/src/**`, `packages/server/src/**`,
  `test/*.ts` imports. Serves: AC1, AC4. Tests: B1.

### Wave 2
- **W2.1** Always a server: the orq-server client in `tasks/client.ts` (with the start stream from
  `watch.ts`); `server` default `<data>/orq.sock`; `orq-server` default listener; the AC3 message;
  remove the CLI's local state (`State`/`Direct` choice, `with-state.ts` uses the client); test
  setup starts an orq-server for the tests that ran without one; B2, B3.
  Touches: `packages/core/src/config/**`, `packages/core/src/tasks/client.ts`, `packages/core/src/state.ts`,
  `packages/cli/src/with-state.ts`, `packages/cli/src/watch.ts`, `packages/server/src/server.ts`,
  `test/orq.ts`, `test/server.ts`, the test files' setup. Serves: AC1, AC2, AC3. Tests: B1, B2, B3.

### Wave 3
- **W3.1** Sessions: the Harness, Sandbox and SessionHost ports and their adapters from
  `herdr.ts` and `trust/`; `session.ts` opens and closes through them; `task.ts`, `cli.ts`,
  `clean.ts` use it; the guard reads the hook input through the Claude Code adapter.
  Touches: `packages/core/src/sessions/**`, `packages/cli/src/herdr.ts`, `packages/cli/src/trust/`,
  `packages/cli/src/task.ts`, `packages/cli/src/cli.ts`, `packages/cli/src/clean.ts`,
  `packages/cli/src/guard/main.ts`. Serves: AC1, AC4. Tests: B1.

### Wave 4
- **W4.1** Lint: the Biome rules and the owner `overrides` in `biome.json`, the adapter import
  boundary, and the fix of every hit (no suppression comments). Touches: `biome.json`, the flagged
  source files. Serves: AC4, AC6. Tests: B1.
- **W4.2** `CODING_STANDARDS.md` (Q10 rules, Q11 comments, the port rule, each with "lint: <rule>"
  or "review"), linked from `AGENTS.md`. Touches: `CODING_STANDARDS.md`, `AGENTS.md`. Serves: AC5.
- **W4.3** Docs: DESIGN.md (topology, ports, state, harnesses), README.md (install: run
  orq-server; no no-server mode), GLOSSARY.md (Session host, Sandbox, TaskStore). Touches:
  `DESIGN.md`, `README.md`, `GLOSSARY.md`. Serves: AC7.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1-AC3, AC6 | cli, api | integration (impl) | B1-B3 run in `bun test`; the gate runs check and biome; `git diff main -- test/` has no changed assertion | the quality gate's run; the diff |
| V2 | AC4 | repo | driven | add an import of an adapter to a CLI command file, run `bunx biome ci .`: it fails naming the rule; undo | the lint output (no committed test, Q18) |
| V3 | AC4, AC5, AC7 | repo | review | the reviewer reads the layout, CODING_STANDARDS.md, AGENTS.md, DESIGN.md, README.md, GLOSSARY.md | the review |
| V4 | AC1, AC2 | Herdr + Claude Code | manual | run `orq-server` with no flags; `orq start`, `orq resume`, `orq clean` one real task in Herdr, with and without `sandbox`: the same session and messages as before | the user, at the PR (Q15: no agent opens a real session) |

## Risk
high: almost every source file moves or changes its imports; the no-server mode that one-machine
users rely on goes away (they must run orq-server); every test that used state gets a new setup.
Blast radius: every `orq` command and `orq-server`. Mitigation: the black-box tests stay as they
assert, waves are checked one by one, and the user's live check at the PR. Priority: the ports
are needed before a second harness (Antigravity) or another storage (Postgres, Neon).

## Assumptions
- Biome's `noRestrictedImports` (with `overrides`) can say "only adapters and entries import
  `**/adapters/**`"; if it cannot, a GritQL plugin does it.
- A Unix socket path under a test's temp `ORQ_DATA` stays below the ~104-byte limit.
- The ~150-line module budget stays a CI warning.
- Users who set `server` today see no change.

## Impl notes
- W2.1: three existing tests assert the no-server mode itself, so their assertions change with Q19/Q20 (the only assertion edits allowed): `remote.test.ts` "a server that is not running is a clear error" expects the AC3 message; `watch.test.ts` "without ORQ_SERVER it fails" expects the AC3 message at `<data>/orq.sock`; `orq.test.ts` "the state is one SQLite file in ORQ_DATA, made on first use" is replaced by B3. Because they describe the mode the user dropped.
- W2.1: `orq watch` fails with the AC3 message when its first connect finds no orq-server (it used to retry forever when `server` was set, and fail "needs a server" when not); after a first connect, a dropped line is reopened as before. Because no `server` now means the default socket, and AC3 says a command that needs the server says how to start it.
