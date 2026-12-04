# 3. The core reaches outside programs through ports; orq always talks to orq-server

**Status:** accepted (T-0006); `orq new` and `orq status` use no server since ADR 0004

## Context
The core called Claude Code, Fence and hc directly, so a second harness (Antigravity, pi) or
session host meant editing it. Task state had two paths: the CLI opened a local SQLite file
when no `server` was set, else it called orq-server over HTTP. A storage port on both paths would
have to keep two implementations of the same 17 operations in step, and Postgres or Neon later
would need a third client-side path.

## Decision
- Four ports, each with one adapter now: Harness (Claude Code), Sandbox (a command prefix,
  Fence), SessionHost (hc), TaskStore (SQLite). The core is divided by domain area
  (`tasks/`, `sessions/`, `config/`), each with its own `adapters/`. Only an adapter or a
  program's entry imports an adapter; Biome's `noRestrictedImports` checks it.
- The no-server mode is gone. With no `server` setting, `orq` uses the socket
  `<data>/orq.sock`, where `orq-server` with no flags listens. Only orq-server has the
  TaskStore. `orq` never starts the server; when nothing answers it fails
  "no orq-server at <path>; start it: orq-server".

## Consequences
- A one-machine user must run `orq-server` too (the one user-visible change of T-0006).
- A new storage (Postgres, Neon) is one TaskStore adapter in orq-server; the CLI does not change.
- Every CLI test that touches state starts an orq-server (`startServerOn` in `test/server.ts`);
  the suite is slower (about 430 s to 530 s on the 1-CPU machine).
- `orq watch` exits with the "no orq-server" message when its first connect fails; it used to
  retry forever when `server` was set.
