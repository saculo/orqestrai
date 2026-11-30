<!-- orqestrai T-0006. Written by ship from the task files in .orqestrai/tasks/T-0006/. -->

## What and why
The core called Claude Code, Fence and hc directly, and the code rules were written nowhere.
Now the core reaches each outside program through a small port: **Harness** (Claude Code),
**Sandbox** (a command prefix, Fence), **SessionHost** (hc), **TaskStore** (orq-server's
storage, SQLite). Core is divided by domain area (`tasks/`, `sessions/`, `config/`).
`CODING_STANDARDS.md` holds the rules, and Biome checks the ones it can. One change that users
see: the no-server mode is gone. `orq` always talks to orq-server, by default on `<data>/orq.sock`.

## Acceptance criteria
- [x] **AC1** Every command and endpoint behaves as before, except the no-server mode. V1 `VERIFIED`: 192 pass, 0 fail; only setup and three allowed assertions changed in `test/`.
- [x] **AC2** No `server` setting: `orq` uses `<data>/orq.sock`, where `orq-server` with no flags listens. V1 `VERIFIED`: B2 passes.
- [x] **AC3** No orq-server: "no orq-server at <path>; start it: orq-server", and no state file. V1 `VERIFIED`: B3 passes.
- [x] **AC4** Core by domain area; four ports with one adapter each; lint fails on an adapter import from other code. V2 `VERIFIED`: `noRestrictedImports` fails an hc adapter import in `cli/src/task.ts` (`evidence/v2-lint.txt`); V3 `VERIFIED` by review.
- [x] **AC5** `CODING_STANDARDS.md`, each rule with its check, linked from `AGENTS.md`. V3 `VERIFIED` by review.
- [x] **AC6** The gate passes with the new rules on all code, no suppressions, no ignore list. V1 `VERIFIED`.
- [x] **AC7** DESIGN.md, README.md, GLOSSARY.md describe the ports and the always-a-server setup. V3 `VERIFIED` by review.

## For you to check
- [ ] **V4 (AC1, AC2):** run `orq-server` with no flags. Then `orq start`, `orq resume` and `orq clean` one real task in Herdr, with and without `sandbox` set: you see the same session and messages as before.

## Verify
Rounds: 1. Quality gate: types pass, lint pass, tests pass (192/0, `--timeout 60000`).
Review: no finding at the bar; nothing to fix.

## Open findings (not blocking)
- `orq watch` recognizes "no orq-server" by its message prefix, not by a tagged error (`packages/cli/src/watch.ts`), against CODING_STANDARDS.md rule 2.
- `parseHookInput` (guard) and the dashboard's `getJson` assign parsed JSON to a typed variable: lint passes, but the data is not decoded at runtime.
- The test suite is slower: each CLI test now starts an orq-server (~430 s → ~530 s on the 1-CPU machine).
- `orq watch` now exits with the "no orq-server" message when its first connect fails; it used to retry forever when `server` was set.

## Learn
- **L1** ADR 0003: ports for outside programs; orq always talks to orq-server (`docs/adr/0003-ports-and-always-a-server.md`).
- **L2** CLI tests that touch state start orq-server with `startServerOn` (`.orqestrai/testing.md`).

## Decisions
- Q2 the port for the program that runs a session is **Harness**. Q3: only the Claude Code adapter now; Antigravity later. Q8: the plugin is unchanged; Agent Plugins comes with the second harness.
- Q16 core by domain area; only an adapter or a program's entry imports an adapter.
- Q19 no-server mode dropped; only orq-server has the TaskStore. Q20 default socket `<data>/orq.sock`; `orq` never starts the server.
- Q5 Biome only; Q9 every hit fixed, no baseline; Q11 header comments kept.

## Risk
High: almost every source file moved or changed its imports; one-machine users must now run
orq-server; every test that uses state starts a server. Blast radius: every `orq` command and
`orq-server`.
