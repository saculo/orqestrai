---
id: T-0016
created: 2026-11-30T16:49:12.086Z
---

A research playbook (playbook-research) in the orq plugin, for tasks that answer a question with evidence and a recommendation and change no product code: spikes, docs research, live checks. Steps: one round of scope questions (the only gate), evidence where each claim says how it was proven (docs link, re-runnable command with its output, or file:line), one report at docs/research/<topic>.md with the answer, evidence table and recommendation, then a PR with just the report. No separate RESEARCH.md, SPEC, VERIFY or LEARN. Add Research to GLOSSARY.md (avoid: spike, investigation). Also move docs/spikes/agy.md to docs/research/agy.md (T-0005's report; the rename missed PR #39's merge) and fix the references to it in the backlog tasks T-0012 to T-0015.
