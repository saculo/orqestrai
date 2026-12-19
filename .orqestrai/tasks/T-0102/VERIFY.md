---
id: T-0102
status: passed
round: 2
---

# Verify: orq watch acts as the orqestrai GitHub App and takes commands from comments

## Round 1

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| types (`bun run check`) | fail | after the verifier's e2e files: `test/watch-bot.test.ts(315,12): error TS2532: Object is possibly 'undefined'` (8 lines); pass before them |
| lint (`bunx biome ci .`) | pass | `Checked 121 files … No fixes applied.` |
| tests (`bun test --timeout 60000`) | pass | `231 pass, 0 fail, 682 expect() calls` (before the e2e files) |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC3 | VERIFIED | `test/watch-bot.test.ts`: one task, one window, bot comment with the installation token, conditional GETs; missing/bad key names `app_key`, rejected App id names `app_id`. `evidence/V1-V3-bun-test.txt` |
| V2 | AC4-AC9 | VERIFIED | `test/watch-bot.test.ts`: readers, bots, non-prefixed and pre-start comments ignored; start with free text, second start, status on issue and PR, PR and inline sends, foreign PR, failed send, MERGED, restart with no repeats |
| V3 | AC5, AC7 | VERIFIED | `test/send-to-session.test.ts`: resume then send (hc, rex), failed send, MERGED refused, `status <id> --json` |
| V4 | AC5 | INCONCLUSIVE | not run: `hc ls` cannot reach the real core socket from the verifier's shell, and a real Claude Code session needs the user's login, which the isolated config lacks |

### Review (reviewer)
**Hypotheses:** cursor and handled-once across restarts; loose command prefix or the bot answering itself; key leak or injection through `[watch] orq`; ETags kept after a failure hiding a retry. Only the first was partly confirmed (R1).

**Prior findings:** none (round 1).

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R1 | Spec | When `orq send` works but the reply POST fails, the comment is retried, so the session can get the same message up to 3 times (breaks AC9) | 85 | yes | `packages/cli/src/commands.ts:107-108`, `comment-feed.ts:97` |
| R2 | Standards | `new Date()` / `Date.now()` instead of Effect `Clock` (CODING_STANDARDS rule 11), and rule 11's `fetch` owner list not updated for `github.ts` | 80 | no | `comment-feed.ts:45`, `github.ts:26,76` |

### Outcome
back to impl: R1; the e2e file's type errors (verifier fixes its own file); V4 needs a decision (driven check the agents cannot run here).

Root causes:
- review:R1:packages/cli/src/commands.ts:107
- quality:types:test/watch-bot.test.ts:315
- check:V4:no reachable hc core and no Claude login in the verifier's environment

## Round 2

### Quality gate
| Command | Result | Evidence |
|---------|--------|----------|
| types (`bun run check`) | pass | `tsc --noEmit`, no errors (the e2e file's types fixed by the verifier) |
| lint (`bunx biome ci .`) | pass | `Checked 121 files … No fixes applied.` |
| tests (`bun test --timeout 60000`) | pass | `239 pass, 0 fail, 772 expect() calls`, 26 files, including the e2e files `test/watch-bot.test.ts` and `test/send-to-session.test.ts` |

### Checks (verifier)
| Check | Claim | Verdict | Evidence |
|-------|-------|---------|----------|
| V1 | AC1-AC3 | VERIFIED | the round 1 e2e test `test/watch-bot.test.ts` passes on the fixed code (full suite above) |
| V2 | AC4-AC9 | VERIFIED | `test/watch-bot.test.ts` passes on the fixed code |
| V3 | AC5, AC7 | VERIFIED | `test/send-to-session.test.ts` passes on the fixed code |
| V4 | AC5 | manual (Q22) | the user, at the PR |
| V5 | AC10 | manual | the user, at the PR |

### Review (reviewer)
**Hypotheses:** the fix still lets another error after the send retry it; the fix hides a reply AC7 needs; the new test passes without the fix. None confirmed.

**Prior findings:** R1 fixed (`commands.ts:109`, test `test/watch-commands.test.ts:245-256`). R2 not fixed, non-blocking.

| # | Axis | Finding | Confidence | Blocking | Where |
|---|------|---------|------------|----------|-------|
| R2 | Standards | (carried over) `Date` instead of Effect `Clock`; CODING_STANDARDS rule 11's `fetch` owner list does not name `github.ts` | 80 | no | `comment-feed.ts:45`, `github.ts:26,76`, `CODING_STANDARDS.md:79` |

### Outcome
passed

Root causes: none

## For the PR body
- R2: time is read with `Date` in `comment-feed.ts` and `github.ts`, not Effect `Clock`; CODING_STANDARDS rule 11's `fetch` owner list does not name `github.ts`.
- V4 (how Claude Code takes a paste from `hc send` / `rex send`) was not run by an agent.
