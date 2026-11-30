<!-- orqestrai T-0005. Written by ship from the task files in .orqestrai/tasks/T-0005/. -->

## What and why
orq runs its task sessions only in Claude Code. This spike checks, from the docs, which of the
features orq relies on Antigravity CLI (`agy`) also has. The report, `docs/research/agy.md`, is
kept for later: when someone decides whether to build an agy adapter. No change to orq's code.

## Acceptance criteria
None: by brief decision Q6, this research-only task skipped plan, impl, verify and learn.
The brief's scope is covered: the 11 agy checks and the GitHub notifications row, each with a
docs or changelog citation.

## For you to check
- [ ] Read `docs/research/agy.md`. The agy docs quotes come from search snippets (the docs site
  was blocked here), so check any row you rely on in a browser.

## Verify
Rounds: 0 (skipped, brief Q6). The diff is Markdown only. Quality gate: not run here.
`bun run check` failed because `tsc` is missing (this worktree has no `node_modules`),
`bun test` did not finish in 5 minutes, and biome could not write its cache in this sandbox.
The changelog quotes and their version sections were checked against the agy CHANGELOG.

## Open findings (not blocking)
- Not checked live (docs only, brief Q3). The report names three rows to try on a machine
  before building: `-i` with a slash command, the guard's deny JSON, and folder trust.

## Learn
- No proposals (learn skipped, brief Q6).

## Decisions
- Docs only; agy was not installed (brief Q3).
- Short path: brief, then the report and this PR (brief Q6).

## Risk
None: documentation only.
