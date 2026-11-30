---
id: T-0005
status: approved
---

# Spike: what Antigravity CLI (agy) supports for orq task sessions, as a report with an adapter recommendation

**Category:** chore (spike: research and a report, no change to orq's code)

**Triage check:** Not found: no agy, Antigravity or Gemini support in `packages/`, `plugin/`,
`DESIGN.md` or `docs/adr/` (searched for antigravity, agy, gemini, codex, adapter). Out-of-scope
match: none (`.orqestrai/out-of-scope/`, archive of T-0001).

**Current behavior:** orq runs task sessions only in Claude Code. It relies on: a first prompt
that is a slash command (`/orq:task <id>`), `--model`, `--add-dir`, the plugin (skills,
agents, one PreToolUse guard hook that denies with exit 2 + stderr reason), pre-trusting the
worktree in Claude's config, subagents with their own model and tools, and `gh pr view` to
learn a PR is merged (RESEARCH.md).

**Desired behavior:** a report that says, for each of the 11 agy features in REQUEST.md and
the GitHub notifications question: works yes/no/partly, how, and the proof (a docs citation). It ends with a recommendation for an agy adapter:
which orq features map directly, which need a workaround, which block it.

**Who sees it:** the user, when deciding whether and how to build the agy adapter.

**Scope:**
- Checks (1)–(11) from REQUEST.md, interactive agy only (never `-p`), from the agy docs (Q3).
- The GitHub question: does a machine user get an item in `GET /notifications` when a PR it
  opened is merged.
- The report, committed in the task's PR.

**Out of scope:**
- Any change to orq's code, plugin or tests.
- Building the agy adapter.
- Headless agy (`-p`).

**Open decisions:**
- none

**Decisions:**
- Q1 playbook: feature, with the report as the deliverable (orq:task Q1).
- Report location (decided by the agent, reversible): `docs/research/agy.md`, so it is reviewed
  in the PR and stays in the repo after `orq clean`.
- Q2 proceed as a spike: the user questioned the playbook instead of answering; reasked as Q6.
- Q3 agy on this machine: (b) docs only. agy is not installed; every row cites the agy docs,
  and nothing is marked verified on this machine.
- Q4 GitHub check: unclear to the user; reasked more simply as Q7.
- Q5 side effects: moot after Q3 (nothing is installed or changed on this machine).
- Q6 path: research only, to use later. After this brief: no plan, impl, verify or learn.
  The agent reads the docs, writes the report, and opens a PR with only the report, so it
  lands on main and survives `orq clean` (decided by the agent: the user wants to keep it).
- Q7 GitHub question: still unclear to the user; the agent decides (reversible): answer it from
  GitHub's notification docs, in one row, and say so if the docs leave it open.

**Assumptions:**
- The public agy docs are enough to answer most rows; a row the docs do not cover is
  marked "unknown (not in the docs)", not guessed.
