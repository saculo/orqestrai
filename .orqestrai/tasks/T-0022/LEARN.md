---
id: T-0022
status: applied
---

# Learn: a task keeps its host and agent; tests and the verifier must control terminal markers

<!-- status: draft | applied. Every proposal is already applied in the task branch; the
user accepts it by merging the PR, or asks to drop it. -->

## What happened
One verify round, passed; no root causes. Two non-blocking review findings (R1 duplicated
fixtures in `test/new-host.test.ts` / `test/resume.test.ts`, R2 a test asserting SESSION's
text). The user dropped `ORQ_SESSION_HOST` / `ORQ_AGENT` as inputs (Q7), rejected agent
detection (Q9/Q10) and let `orq resume` stop serving orq-server tasks (Q15). Plan found that
tests inherit the runner's `HC_TERMINAL_ID`, which would now pick the host. V4 (README) and V5
(real Rex markers) wait for the user at the PR.

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | adr | ADR 0006: the host/agent choice order, the orq-owned SESSION file beside STATE, `ORQ_SESSION_HOST`/`ORQ_AGENT` no longer inputs, `orq resume` without orq-server | SPEC Design ("The record is a file orq owns"), Q7, Q15, Impl note W1.2 | `docs/adr/0006-a-task-keeps-its-session-host-and-agent.md` |
| L2 | out-of-scope | Detecting the agent from the environment is rejected | BRIEF Q9, Q10 | `.orqestrai/out-of-scope/detect-the-agent-from-the-environment.md` |
| L3 | testing | `test/orq.ts` strips terminal markers and host/agent vars; a test sets the one it needs. `orq resume` joins the no-orq-server line | SPEC plan fact (tests inherit `HC_TERMINAL_ID`), W1.2, AC9 | `.orqestrai/testing.md` |
| L4 | verify-skill | verify-cli: unset the terminal markers when isolating a run; 4b says how rex is picked now (`--host`, marker, setting; resume uses SESSION) instead of "with `host = "rex"`, orq calls rex" | AC2/AC3 change the 4b rule; V1 drove rex with `REX_BLOCK` | `.claude/skills/verify-cli/SKILL.md` |

## Considered, not proposed
- R1 (shared fixture for new-host/resume tests): one finding, non-blocking, already in the PR body; a testing.md line would point at duplicated code rather than a helper.
- R2 (asserting an internal file's text): a single instance, not repeated across rounds.
- Glossary: "Session host" was already updated in the diff; "agent" vs "harness" naming is unchanged by this task.
- Reviewer's 5 timeouts at the 5000 ms default: already covered by `.orqestrai/testing.md`.
