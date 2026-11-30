---
id: T-0006
status: passed
round: 1
---

# Verify: ports and adapters, always a server, CODING_STANDARDS.md checked by Biome

## Round 1

### Quality gate
One component: the repository root (`AGENTS.md`, `## Checks`); all 68 changed files are under it.
Run on the tree of `0ea8e22` (wave 4, before this file).

| Command | Result | Evidence |
|---------|--------|----------|
| `bun run check` | pass | `tsc --noEmit`, no output |
| `bunx biome ci .` | pass | `Checked 91 files … No fixes applied.` |
| `bun test` | pass | `--timeout 60000` (.orqestrai/testing.md: 5 s timeouts on this loaded 1-CPU machine are not failures): `192 pass, 0 fail, Ran 192 tests across 15 files. [531.92s]` |

Not configured: none.

### Checks (verifier)
No `e2e` or `driven` check needs a running app, so the verifier was not started. V2 is a
deterministic lint command; the orchestrator ran it, as T-0003 did with actionlint.

| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC3, AC6 | VERIFIED | B1-B3 pass in the gate's `bun test`; `git diff main -- test/` changes only setup, helpers, one import path, and the three assertions SPEC.md Impl notes allow (the reviewer checked it too) |
| V2 | AC4 | VERIFIED | an import of the hc adapter added to `packages/cli/src/task.ts`: `bunx biome ci .` exits 1 with `lint/style/noRestrictedImports: Only an adapter or a program entry may import an adapter.`; file restored. `evidence/v2-lint.txt` |
| V3 | AC4, AC5, AC7 | VERIFIED | the reviewer read the layout (ports, adapters, composition only in entries), CODING_STANDARDS.md, the AGENTS.md link, DESIGN.md, README.md, GLOSSARY.md: no finding |
| V4 | AC1, AC2 | manual | the user, at the PR: run `orq-server` with no flags; start, resume and clean one real task in Herdr, with and without `sandbox` |

### Review (reviewer)
**Hypotheses:** (1) the client misreads "cannot connect", so AC3 fails or hides other errors:
not confirmed; (2) a CLI path still opens SQLite: not confirmed; (3) the adapter boundary can be
bypassed, or suppressions/an ignore list exist: not confirmed; (4) test assertions changed beyond
the three allowed: not confirmed.

**Prior findings:** none (round 1).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| — | — | no finding at confidence 75 or more | — | — | — |

The reviewer's own `bun test` run (default 5 s timeout, load 12-14) had 21 timeouts; the gate's
run with `--timeout 60000` on the same tree had none.

### Outcome
passed

Root causes: none.

## For the PR body
- `orq watch` recognizes "no orq-server" by its message prefix, not by a tagged error
  (`packages/cli/src/watch.ts:56`), against CODING_STANDARDS.md rule 2 (reviewer, below the bar, ~70).
- `parseHookInput` (guard) and the dashboard's `getJson` assign parsed JSON to a typed variable:
  lint passes, but the data is not decoded at runtime (Schema in the guard would load Effect on
  every tool call).
- The test suite takes longer: each CLI test now starts an orq-server (~430 s → ~530 s here).
- `orq watch` now exits with the "no orq-server" message when its first connect fails; it used to
  retry forever when `server` was set (Impl notes, W2.1).
