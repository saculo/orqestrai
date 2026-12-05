<!-- orqestrai T-0022. Written by ship from the task files in .orqestrai/tasks/T-0022/. -->

## What and why
One VPS serves the Mac (Rex app), the laptop (Herdr) and the iPhone (Rex app). Until now the
session host was one per machine (the `host` setting), so `orq new` typed in a Rex terminal
could open the task in herdr-core, and `orq resume` could move a task to another host. Now
`orq new` picks the host from `--host`, else the terminal it runs in, else the setting, else
herdr; the agent from `--agent`, else the setting, else claude. A task keeps both, and
`orq resume` reopens it there. Both print one line saying what was chosen and why.

## Acceptance criteria
- [x] **AC1** `--host herdr|rex` wins over terminal and setting. V3 `VERIFIED`: `--host herdr --agent agy` from a Rex shell → `host herdr (--host), agent agy (--agent)`, hc ran agy, rex no calls.
- [x] **AC2** A Herdr terminal (`HC_TERMINAL_ID`) gives herdr, a Rex terminal (`REX_BLOCK`/`REX_SESSION`) gives rex. V1 `VERIFIED`: `REX_BLOCK` + `host = "herdr"` → `host rex (Rex terminal)`, rex got the window, hc nothing. Real Rex: V5 below.
- [x] **AC3** Both or neither markers → the setting, else herdr. V3 `VERIFIED`; B4 tests.
- [x] **AC4** Agent: `--agent`, setting, claude; never detected. V3 `VERIFIED`; B5 tests (`CLAUDECODE` set gives claude).
- [x] **AC5** Hand-set `ORQ_SESSION_HOST` / `ORQ_AGENT` change nothing. Covered by tests (B6, config tests incl. no settings file); quality gate pass.
- [x] **AC6** A bad `--host` / `--agent` fails naming the allowed values, nothing made. V3 `VERIFIED`: `--host tmux` → `allowed: herdr, rex`, tasks folder unchanged.
- [x] **AC7** `orq new` prints the choice line. V1 `VERIFIED`: `host rex (Rex terminal), agent claude (default)`.
- [x] **AC8** `orq resume` reopens in the recorded host and agent; flags move the task. V2 `VERIFIED`: resume from a Herdr terminal → `host rex (the task), agent claude (the task)`, rex window again, hc nothing.
- [x] **AC9** `orq resume` needs no orq-server; missing folder / gone worktree is an error, no host called. Covered by tests (B10; the tests run with no server).
- [ ] **AC10** README: "One VPS, many devices"; Configure documents `agent`, `[projects]`, `--host`, `--agent`. Manual (V4).

## For you to check
- [ ] **V4 (AC10)**: read README: "One VPS, many devices" names the three devices, Tailscale, the host rule and `orq status`; Configure lists `agent`, `[projects]`, `--host`, `--agent`.
- [ ] **V5 (AC2)**: on the VPS, in a Rex terminal, run `env | grep ^REX_` (the names should include `REX_BLOCK` or `REX_SESSION`), then `orq new --project <p> --playbook feature "…"`: the task opens as a Rex window and the line says `host rex (Rex terminal)`.

## Verify
Rounds: 1. Quality gate: types pass, lint pass, tests pass (192, incl. 3 e2e). Review: no blocking findings.

## Open findings (not blocking)
- R1: the fixtures of `test/new-host.test.ts` and `test/resume.test.ts` are duplicated; a shared module would help.
- R2: one test in `test/new-host.test.ts` asserts the SESSION file's text; the next resume is the observable.
- The Rex marker names (`REX_BLOCK`, `REX_SESSION`) come from a web search; V5 checks them on the VPS.

## Learn
- **L1** ADR 0006: a task keeps its session host and agent in its own SESSION file: `docs/adr/0006-a-task-keeps-its-session-host-and-agent.md`.
- **L2** Out of scope: detecting the agent from the environment: `.orqestrai/out-of-scope/detect-the-agent-from-the-environment.md`.
- **L3** Tests clear the terminal markers; `orq resume` needs no server: `.orqestrai/testing.md`.
- **L4** How orq picks rex, and resume's record: `.claude/skills/verify-cli/SKILL.md`.

## Decisions
- The record is `~/.orq/tasks/<id>/SESSION`, a file orq owns, not STATE (the playbooks own STATE; ADR 0005, 0006).
- `orq resume` serves only tasks made by `orq new`; tasks kept by orq-server are no longer resumed (Q15).
- `ORQ_SESSION_HOST` / `ORQ_AGENT` are no longer inputs (Q7). The agent is not detected (Q10).

## Risk
Medium: changes how every task session is started and resumed; `orq resume` drops orq-server
tasks; a machine set up with `ORQ_SESSION_HOST` / `ORQ_AGENT` changes behavior; Rex marker
names unconfirmed from Rex's docs (V5). Blast radius: `orq new` and `orq resume`; `orq clean`
and `orq status` unchanged.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
