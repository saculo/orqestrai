---
id: T-0006
status: approved
---

# Ports for the harness, sandbox, session host and state store, and written coding standards checked by lint

**Category:** chore (a refactor, plus standards and lint)

**Triage check:** Not built. The state store is already one interface (`Db`) with two
implementations, chosen by the `server` setting (`ORQ_SERVER`): the local SQLite file, and a
client that sends each call over HTTP to orq-server (which keeps its own SQLite file). The
harness (Claude Code), the sandbox (a command prefix) and the session host (hc) are plain
functions, mixed together in the module that builds and runs the session command. No coding
standards are written; lint is Biome's recommended preset with no import-boundary check.
Out-of-scope match: none. (RESEARCH.md)

**Current behavior:** The core of orq (start, resume, clean, watch) calls Claude Code, Fence and
hc directly: it builds a `claude …` command line, edits Claude's trust file, prefixes the
sandbox words and runs `hc` itself. Adding a second harness (Antigravity, pi) or another session
host would mean editing that core code. Code conventions (one error type, `Effect.gen`, header
comments, black-box tests) are followed but written nowhere, and lint checks none of them.

**Desired behavior:** The core reaches each outside program only through a port with one small
interface, as small as today's code needs:
- **Harness**: what runs the task session (the command line, the worktree pre-trust and its
  removal, reading the guard hook's input). Adapter: Claude Code.
- **Sandbox**: what wraps the session command. Adapter: a command prefix (Fence).
- **Session host**: where the session runs and stays alive (open, find, label, close). Adapter: hc (herdr).
- **TaskStore** (Q19): orq-server's storage of task state. Adapter: SQLite. The CLI always
  talks to orq-server; it no longer opens the SQLite file itself.

GitHub (`gh`) and git stay plain code. Apart from the no-server mode (Q19), a user sees no difference: the same commands, flags,
settings keys, environment variables, output and exit codes; the existing tests pass without
changing what they check.

`CODING_STANDARDS.md` (own words, plain ASD-STE100 English) states the rules; Biome checks
every rule it can, including which code may import an adapter; the rest are review rules. Lint
passes clean on the whole codebase.

**Who sees it:** Contributors and the agents that change orq's code (impl, review). orq users
see nothing.

**Scope:**
- The four ports and their current adapters, in the CLI, core and server packages.
- `CODING_STANDARDS.md`, linked from `AGENTS.md`; Biome rules and plugins for the checkable rules.
- Fixing all existing code that a new rule flags (no ignore list).
- DESIGN.md and GLOSSARY.md updated to name the ports.

**Out of scope:**
- A second harness (Antigravity, pi) or any second adapter.
- The plugin, skills and the guard's rules; moving the plugin to the Agent Plugins standard
  (the Antigravity task does that, when a second harness needs it).
- GitHub as a port.
- A second linter (oxlint) or a baseline of ignored hits.
- course-video-manager's app-specific rules (Course Versions, menus, recorder, React).

**Open decisions:** none.

**Decisions:**
- Q19 (plan, changes this brief): drop the no-server mode. `orq` always reaches task state through orq-server; only orq-server has a storage port (TaskStore, SQLite adapter now; Postgres or Neon later). This is the one user-visible change of the task: a one-machine user must run orq-server too.
- Q2 Port name: Harness (the program that runs a task session), not Agent.
- Q3 Second harness: not in this task; only the port and the Claude Code adapter. Antigravity comes later.
- Q5 Lint tool: Biome only (built-in rules, GritQL plugins, per-folder import limits); a rule it cannot check is a review rule in CODING_STANDARDS.md.
- Q7 Refactor only: yes; no user-visible change, tests unchanged in what they assert. The user asked why the state store has "SQLite" and "orq-server" adapters; answered at the gate (one machine: the CLI opens the local file; several machines: the CLI calls orq-server, which opens its own file).
- Q8 Plugin: unchanged; Agent Plugins (agent-plugins.org) covers only skills and MCP, not hooks or subagents. Move to it in the Antigravity task.
- Q9 Existing code a new rule flags: fixed in this task; no ignore list.
- Q10 Rules: the general TypeScript and Effect rules from course-video-manager (Effects never dropped; failures in Effect as tagged errors; config read at the entry point; exhaustive switch; no `any`/`as`; no floating promises; careful optional parameters; deep modules; one owner for `process.env`, `fetch`, `Date`, `console`; dependencies passed in; test behavior, fake only at system boundaries), plus "the core uses outside programs only through a port". Not its app-specific rules.
- Q12 Approve BRIEF.md: yes.
- Q11 Comments: keep the header comment on each file, JSDoc on exports, and comments that say why.

**Assumptions:**
- The two bare `fetch` calls to orq-server (`orq watch`'s start stream, `orq trigger github`)
  count as outside access, so they follow the "one owner for `fetch`" rule; whether the start
  stream joins the State store port is a plan decision.
- The ~150-line module budget stays a CI warning, as today.
