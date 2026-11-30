---
id: T-0006
status: applied
---

# Learn: ports and adapters, always a server, coding standards checked by Biome

## What happened
One verify round, passed, no root causes and no review finding at the bar. The task began as a
refactor with no user-visible change (Q7), but at plan the user asked for a storage port only on
orq-server (Q17), which conflicted with the approved brief; Q19 dropped the no-server mode and
Q20 made `<data>/orq.sock` the default. Every CLI test that touches state now starts an
orq-server, and the suite got slower (~430 s to ~530 s). The reviewer's own `bun test` at the
default timeout had 21 timeouts; the gate's run with `--timeout 60000` had none.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | adr | Record the four ports, the adapter import boundary, and dropping the no-server mode (always orq-server, default socket, never auto-started), with its costs | SPEC Q16, Q19, Q20; BRIEF Q19 ("the one user-visible change"); VERIFY "For the PR body" | `docs/adr/0003-ports-and-always-a-server.md` |
| L2 | testing | A CLI test that touches state must start orq-server with `startServerOn(<ORQ_DATA>)`; keep the socket path short | SPEC Q19 ("the CLI tests that ran without a server start one"), Assumptions (socket ~104-byte limit); diff of `test/server.ts` and five test files | `.orqestrai/testing.md` |

## Considered, not proposed
- Glossary: Harness, Session host, Sandbox and TaskStore were already added by the task (W4.3).
- Agent rules: CODING_STANDARDS.md, linked from AGENTS.md, is the task's own output; no rule had to be repeated in review.
- Timeouts in the reviewer's `bun test`: `.orqestrai/testing.md` already says to rerun with `--timeout 60000`.
- Out-of-scope: Agent Plugins and a second harness were postponed to the Antigravity task, not rejected.
- `orq watch` matching "no orq-server" by message prefix (below the review bar): a code follow-up for the PR body, not a project rule.
