---
name: playbook-research
description: orqestrai playbook for a question-only request - a task that answers a question with evidence and a recommendation and changes no product code - such as a spike, docs research or a live check. Its result is a report in docs/research/, shipped as a PR. Loaded by orq:task; do not run it alone.
---

# Playbook: research

The steps, in this order. `orq:task` runs them and keeps the records; this file says only
which steps, what each one writes, and when it is done.

| Step     | Skill                          | Writes                                  | Done when                         | Next                     |
|----------|--------------------------------|-----------------------------------------|-----------------------------------|--------------------------|
| triage   | `orq:research`, section Triage | `BRIEF.md`                              | `BRIEF.md` has `status: approved`, or the task is `DROPPED` | research, at once; nothing if dropped |
| research | `orq:research`                 | `docs/research/<topic>.md`, `evidence/` | every claim in the report has its proof or is marked "not proven" | ship, at once |
| ship     | `orq:ship`                     | `PR.md`, the PR, link `gh-pr`           | the PR is open, task `WAITING FOR ME` | nothing: the user merges |

Gate: `BRIEF.md` (the user approves it).

No `RESEARCH.md`, `SPEC.md`, `VERIFY.md` or `LEARN.md`. No product code changes.

Ends with: an open PR with the report and the task files, the PR linked to the task (`gh-pr`).
