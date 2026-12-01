<!-- orqestrai T-0016. Written by ship from the task files in .orqestrai/tasks/T-0016/. -->

## What and why
A task that only answers a question (a spike, docs research, a live check) used to run the feature playbook and fill its spec, verify and learn sections with "skipped" (T-0005). This PR adds a **research playbook**: one round of scope questions (the only gate), then evidence where every claim says how it was proven (docs link, re-runnable command with its output, or `file:line`), then one report in `docs/research/<topic>.md`, then a PR. To fix backlog tasks that point at the moved agy report, it also adds `orq set-request <id> "<request>"`, which rewrites a backlog task's request. After review (PR comment on the research column): the dashboard's board now has status columns (TODO, IN PROGRESS, WAITING, DONE), the same for every playbook, with the playbook and step on each card, so a new step adds no column.

## Acceptance criteria
- [x] **AC1** `orq set-request` on a backlog task replaces its title, branch name and stored REQUEST.md body (front matter kept); `orq start` writes the new one; `orq show` lists a "request" event. V1 `VERIFIED`: B1 in `test/set-request.test.ts`.
- [x] **AC2** On a started task it fails, names the worktree's REQUEST.md, and changes nothing. V1 `VERIFIED`: B2.
- [x] **AC3** On an unknown id it fails with "no task <id>". V1 `VERIFIED`: B3.
- [x] **AC4** The same through orq-server over TCP. V1 `VERIFIED`: B4.
- [x] **AC5** `research` is a step: `set-state` accepts it, `orq show` prints it, and an older state file keeps all its tasks (migration 0005). V1 `VERIFIED`: B5, B7.
- [x] **AC9** The board has one column per status group, the same for every playbook: TODO (backlog included), IN PROGRESS, WAITING (WAITING FOR ME and BLOCKED), DONE; each card shows its playbook and, once started, its step. V1 `VERIFIED`: B6 in `test/dashboard-view.test.ts`.
- [ ] **AC6** The research playbook (skills `playbook-research`, `research`; ship's research variant; `orq:task` picks it for question-only requests). Manual, see below.
- [ ] **AC7** The agy report is at `docs/research/agy.md`; DESIGN.md, README.md and the plugin description name both playbooks, the research step and `orq set-request`; GLOSSARY.md defines Research. Manual, see below.
- [ ] **AC8** T-0012 to T-0015 name `docs/research/agy.md`. Manual, after deploy, see below.

## For you to check
- [ ] **V2 (AC6):** read `plugin/skills/workflow/playbook-research/SKILL.md` and `plugin/skills/workflow/research/SKILL.md`, and the research parts of `ship/SKILL.md` and `task/SKILL.md`. Do the steps read right? T-0012 will be the first real run.
- [ ] **V3 (AC7):** read the docs diff. `docs/spikes/` is gone and `docs/research/agy.md` is there unchanged; DESIGN.md, README.md and `plugin/.claude-plugin/plugin.json` name both playbooks, the research step and `orq set-request`.
- [ ] **V4 (AC8):** after merge and server deploy, run these four commands (in **bash**: fish has no heredocs), then `orq show T-0012`. It should name `docs/research/agy.md`. Each one is the old request with `docs/spikes/agy.md` replaced by `docs/research/agy.md`.

```bash
orq set-request T-0012 "$(cat <<'EOF'
Live check of agy (Antigravity CLI), interactive only, no code changes: install agy on one machine and check the three rows the T-0005 docs spike left open or risky. (1) Does agy -i "/orq:task <id>" run the skill as its first prompt? (2) Does a PreToolUse hook that prints {"decision":"deny","reason":...} with exit 0 deny the call and show the reason, and does an exit-2 hook fail open? (3) Does adding a new worktree's exact path to trustedWorkspaces in ~/.gemini/antigravity-cli/settings.json skip the trust prompt? Add the results to docs/research/agy.md. See docs/research/agy.md (T-0005).
EOF
)"
```
```bash
orq set-request T-0013 "$(cat <<'EOF'
Choose the agent CLI for task sessions: a setting in .orqestrai/config.toml, default claude, with agy as the other option. With agy, orq builds agy --model <m> [--add-dir <d>...] -i "/orq:task <id>" with the same ORQ_* env, pre-trusts the worktree in agy's trustedWorkspaces before the session opens, and removes it on orq clean (as ADR 0001 does for Claude). Depends on the agy live check. See docs/research/agy.md (T-0005).
EOF
)"
```
```bash
orq set-request T-0014 "$(cat <<'EOF'
orq guard in agy mode: read agy's PreToolUse input (toolCall.name, toolCall.args), map agy's tool names (run_command and the file tools) onto guard rules G1-G4, and deny by printing {"decision":"deny","reason":...} with exit 0. agy fails open on a non-zero exit, so malformed input and crashes must still deny where they do today; test that. Depends on the agy live check. See docs/research/agy.md (T-0005).
EOF
)"
```
```bash
orq set-request T-0015 "$(cat <<'EOF'
Make the orq plugin installable and working in agy: try agy plugin install from the local plugin directory first, then add what agy lacks: an agy hooks.json running orq guard on agy's tool names, and subagent frontmatter mapped to agy (model sonnet -> flash, opus -> pro, or inherit; tools to agy tool names). The Claude Code plugin must keep working unchanged. See docs/research/agy.md (T-0005).
EOF
)"
```

## Verify
Rounds: 3. Quality gate: types pass, lint pass, tests pass (198 tests).
Review: round 1 had one blocking finding: `main` merged T-0006 under the task, so the code targeted deleted files. Impl rebuilt the branch on `main` and redid the code on the TaskStore structure. It also fixed two test findings: a weak event assertion, and B2 not checking that nothing changed. Round 3 checked the status board (W3.1), added after the PR comment: no blocking findings.

## Open findings (not blocking)
- **R4:** in `packages/core/src/tasks/store.ts`, `setRequest`'s doc comment was inserted between `setType`'s doc comment and `setType` (cosmetic).
- **R6:** the B6 test does not pin that a backlog (not started) task is in the TODO column; the code puts every TODO task there (`board.ts`).
- **R5:** a `set-request` racing an `orq start` on the same backlog task can leave the branch name in the state different from the git branch (`startTask` reads `task.branch` before the claim, `packages/cli/src/task.ts:84-91`). Narrow: it needs a person running both at once.

## Learn
- **L1** ADR 0004: all playbooks share one step list; a new step for a playbook costs a `tasks` table rebuild migration (and, since the status board, no board column): `docs/adr/0004-one-step-list-for-all-playbooks.md`.
- **L2** Glossary: the research task vs the `research` step vs triage's `RESEARCH.md`: `GLOSSARY.md`.
- **L3** Testing: match the whole event line in `orq show` output: `.orqestrai/testing.md`.
- **L4** Testing: the full suite takes 8-18 minutes on the 1-CPU machine; run it in the background: `.orqestrai/testing.md`.

## Decisions
- A new `research` step after triage; a research task runs triage -> research -> ship (Q11, ADR 0004).
- The board's columns are status groups, not steps, the same for every playbook; the playbook and step are on each card (Q16, from the PR comment; in this PR, Q17).
- `orq set-request` works on backlog tasks only (no worktree); a started task is refused with a pointer to its worktree's REQUEST.md (Q8).
- A claim that cannot be proven stays in the evidence table marked "not proven", and the recommendation never rests on it alone (Q4).
- Intermediate records go in `.orqestrai/tasks/<id>/`; the result goes in `docs/research/<topic>.md`. No RESEARCH/SPEC/VERIFY/LEARN for a research task (Q9).
- V3 is manual: there is no verify skill for docs checks (Q15).

## Risk
Medium. The PR adds a `tasks` table rebuild migration on the live state file (B7 covers an older state file), a new write endpoint on orq-server, and a change to ship, the last step of every task. Blast radius: the state database, `orq set-state`, research tasks' PR bodies, and the dashboard's board layout.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
