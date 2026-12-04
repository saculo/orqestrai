---
name: research
description: orqestrai research steps. Triage of a research task (one round of scope questions, then an approved BRIEF.md) and the research itself - evidence where each claim says how it was proven, and a report in docs/research/. Loaded by orq:task through playbook-research; do not run it alone.
---

# orqestrai: research

Input: `.orqestrai/tasks/<id>/REQUEST.md`.
Output: `BRIEF.md`, then `docs/research/<topic>.md`, with long outputs in
`.orqestrai/tasks/<id>/evidence/`.

A research task answers a question with evidence and a recommendation. It changes no
product code. Load `orq:principle-prove-it-works`.

## Triage

1. Read `REQUEST.md`, `AGENTS.md` / `CLAUDE.md` and `GLOSSARY.md`, if they exist. Look at
   existing reports in `docs/research/` so you do not answer a question twice.
2. Run `orq create-artifact <id> BRIEF` and fill it: the **question** (one sentence), the
   **scope** (what you will look at), what is **out**, and the **decisions** (how deep, which
   sources, what may be run on this machine).
3. Ask one round of scope questions with `orq:grill` (the answers go in `BRIEF.md`). Ask only
   what you cannot decide yourself. Do not ask a second round: decide the rest and write it
   in the brief.
4. The gate: the user approves `BRIEF.md` (`orq:task`, Gates). It is the only gate of this
   playbook. Use "research task" in the brief, never "spike" or "investigation".

## Research

Answer the question in `BRIEF.md`, inside its scope. Do not change product code.

Every claim in the report says how it was proven, with one of three proofs:

- **Docs:** a link to the page, with the quote when the wording matters.
- **Command:** the command to re-run it and its output. If the output is long, put it in
  `.orqestrai/tasks/<id>/evidence/<name>.txt` (or `.md`), commit it, and link it.
- **Code:** `file:line`.

A claim you could not prove is marked **not proven**, with why (blocked page, no access,
no time). A not-proven claim is never the only support of the recommendation. If the
recommendation needs one, say so as a risk, and name the cheapest check that would settle it.

## The report

Write `docs/research/<topic>.md` (a short, lowercase name for the topic). One H1 with the
question, then:

- **Answer:** the answer in a few sentences, first.
- **Evidence:** a table, one row per claim:

  | # | Claim | Proven | Proof |
  |---|-------|--------|-------|
  | 1 | <the claim> | yes / not proven (why) | <link, command and output, or `file:line`> |

- **Recommendation:** what to do, and the risks left by not-proven claims.

Keep it short. Commit the report and `evidence/` at the end of the step, following `orq:git`.
Then ship (`orq:ship`, research variant).

## Never

- Change product code, or run a command that changes the user's machine or data outside the
  task worktree, unless `BRIEF.md` allows it.
- Write a claim without a proof or a "not proven" mark.
- Make a not-proven claim the only support of the recommendation.
- Write `RESEARCH.md`, `SPEC.md`, `VERIFY.md` or `LEARN.md`.
