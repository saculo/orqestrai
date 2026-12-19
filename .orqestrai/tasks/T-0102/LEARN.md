---
id: T-0102
status: applied
---

# Learn: orq watch acts as the orqestrai GitHub App and takes commands from comments

## What happened
Two verify rounds. Round 1 had three root causes: a reply POST that failed after a good
`orq send` made the comment retry, so the session could get the message 3 times (R1, fixed in
round 2); type errors in the verifier's own e2e file (`test/watch-bot.test.ts:315`, TS2532);
and V4 (a real paste into Claude Code) could not run, because the verifier's shell cannot reach
the real hc core and has no Claude login. The user made V4 manual (Q22). R2 (`Date` not Effect
`Clock`; CODING_STANDARDS rule 11 does not name `github.ts` for `fetch`) stayed open, non-blocking,
and goes to the PR body. The verifier wrote its own `FakeGithub` class in `test/watch-bot.test.ts`,
next to the implementer's `test/fake-github.ts`, because the verify-cli skill does not say how
to drive `orq watch`. The task itself added ADR 0007 and the GLOSSARY entries (Watch, Bot command).

## Proposals
| # | Kind | Change | Evidence in this task | Applied in |
|---|------|--------|-----------------------|------------|
| L1 | verify-skill | New section 4c: drive `orq watch` against `test/fake-github.ts` (env, test key, settings with `[watch] orq`, run and poll, sends), and say that a real paste into Claude Code is a manual check | Round 1 V4 root cause and Q22; the verifier's second fake GitHub in `test/watch-bot.test.ts` | `.claude/skills/verify-cli/SKILL.md` |
| L2 | verify-skill | The e2e file's quality gate line now also runs `bun run check` (types), not only biome | Round 1 root cause `quality:types:test/watch-bot.test.ts:315` | `.claude/skills/verify-cli/SKILL.md` |
| L3 | testing | Name the GitHub test helper (`ORQ_GITHUB_API`, `startFakeGitHub`, test key, `[watch] orq`) next to the hc and rex fakes | Two fake GitHub servers in one task (`test/fake-github.ts`, `test/watch-bot.test.ts`) | `.orqestrai/testing.md` |

## Considered, not proposed
- ADR for the orqd split and GLOSSARY for Watch / Bot command: the task already wrote ADR 0007 and both entries.
- R2 (`Date` vs `Clock`, rule 11's `fetch` owner list): a fix to this task's code and to CODING_STANDARDS, not a new rule; it is in the PR body.
- R1 (side effect done, then the reply fails, so a retry repeats the side effect): one round only; not yet a repeated cause for an agent rule.
- Out-of-scope entries (webhook, batching, thread context): the user did not reject them as concepts; the BRIEF keeps the webhook as a later option, and Q17 is a scope choice for this task.
- Merging the two fake GitHub servers: a code change, outside learn.
