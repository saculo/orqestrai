---
id: T-0100
status: approved
risk: low
---

# orq keeps tasks and worktrees in ./.orq and starts sessions in the current directory

## Open decisions

## Decisions
- Q12 Seams: the `orq` CLI as a process, cwd = a temp folder: yes.

## Acceptance criteria
- **AC1** `orq new` run in folder D writes the task's STATE at `D/.orq/tasks/T-NNNN/STATE` and its
  worktree at `D/.orq/worktrees/<project>/T-NNNN-<slug>`.
- **AC2** The task session of `orq new` and `orq resume` starts in D (the host's cwd, or the
  printed `cd D && …` command), and the harness trusts D.
- **AC3** `orq status` run in D lists the tasks in `D/.orq/tasks`; run in another folder it
  does not list them. `orq status --html` writes `D/.orq/status.html`.
- **AC4** `ORQ_HOME` and `ORQ_HOME_REPO` have no effect. A `home` key in the settings file is
  an unknown key: orq fails and names it.
- **AC5** orqestrai's docs, help text and the verify-cli skill do not name a home repo,
  `~/.orq`, `ORQ_HOME` or `ORQ_HOME_REPO` (old task files under `.orqestrai/tasks/` and
  DESIGN.md's note on the author's setup excepted).

## Operations
| Operation | Class | Why |
|-----------|-------|-----|
| `orq new` | integration (unchanged) | only the folders it uses change; git, host and trust steps stay as they are |
| `orq resume` | integration (unchanged) | only the session cwd and the task folder change |
| `orq status` | transformation (unchanged) | reads STATE files; only the folder changes |
| settings file | n/a: boundary parsing | one key less in the key map |

## Seams
- The `orq` CLI as a process (`test/orq.ts`), started with `cwd` = a temp folder D: what it
  prints, the files under `D/.orq`, the fake hc / rex log, the trust entry in the temp Claude
  config. This is the seam of every existing `orq new` / `resume` / `status` test.

## Behaviors
- **B1 (AC1, AC2)** `orq new` in D puts the task under `D/.orq` and opens the session in D.
  Given a project in the settings and the fake hc. When `orq new --project p …` runs with cwd D.
  Then STATE is at `D/.orq/tasks/T-0100/STATE` with `worktree: D/.orq/worktrees/p/T-0100-<slug>`,
  that worktree exists, hc's `run` has `--cwd D`, and Claude's config trusts D.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B2 (AC2)** `orq resume` in D reopens the task's session in D.
  Given a task made by `orq new` in D. When `orq resume T-0100` runs in D. Then the host opens
  the session with cwd D and `ORQ_STATE=D/.orq/tasks/T-0100/STATE`.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B3 (AC3)** `orq status` sees only the tasks of the folder it runs in.
  Given a task made by `orq new` in D. When `orq status` runs in D, and then in an empty folder E.
  Then D lists T-0100; E lists no task. `orq status --html` in D prints `D/.orq/status.html` and the file exists.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B4 (AC4)** The old variables do not move anything.
  Given `ORQ_HOME=X` and `ORQ_HOME_REPO=Y` in the env. When `orq new` runs in D. Then the task is
  under `D/.orq`, the session cwd is D, and X has no `tasks` folder.
  Level: integration. Seam: orq CLI. Pattern: none.
- **B5 (AC4)** The `home` key is rejected.
  Given a settings file with `home = "/x"`. When any `orq` command runs. Then it fails and the
  error names the key `home` (the existing unknown-key error).
  Level: integration. Seam: orq CLI. Pattern: none.

## Design
- The folder is `process.cwd()` as it is, not the git top level: the user asked for "the
  current directory", and orq must not know where it runs.
- Config gets one value for the current directory; the root is `<cwd>/.orq`. Both replace
  `orqHome` and `homeRepo`, so the "where" decision is in one place (config). Names are an impl choice.
- `home` leaves the settings key map, so the existing unknown-key error covers old files
  (smallest change; no special message).
- Existing tests stop setting `ORQ_HOME` / `home` and spawn orq with `cwd` = their temp folder;
  test names and comments say "the folder orq runs in", not "home repo".
- ADR 0005 keeps its text; one added line: since T-0100 the task folders, worktrees and the
  session cwd are the folder orq runs in (`./.orq`). ADR 0001's status line says the trusted
  folder is the one orq runs in.

## Tasks
### Wave 1
- **W1.1** Root and session cwd from the current directory; remove `ORQ_HOME`, `ORQ_HOME_REPO`
  and the `home` key; update every test that used them; add B3's other-folder case, B4 and B5.
  Touches: `packages/core/src/config/config.ts`, `settings.ts`, `packages/cli/src/{new,resume,status,cli}.ts`
  (incl. the `--html` help text), the claude and agy harnesses, `sessions/session.ts`,
  `hc`/`rex` adapter comments, `test/*.test.ts` that set `ORQ_HOME` / `home`.
  Serves: AC1–AC4. Tests: B1–B5.
- **W1.2** Docs. Touches: `README.md`, `docs/state.md` (paths, the example worktree),
  `GLOSSARY.md` (remove Home repo; Task session, Harness, STATE say "the folder orq runs in"),
  `docs/adr/0005-…md`, `docs/adr/0001-…md` (status line), `.claude/skills/verify-cli/SKILL.md`
  (isolate with a temp cwd, not `ORQ_HOME` / `home`), `.orqestrai/testing.md`. Serves: AC5.

## Verification plan
| Check | Claim | Surface | Kind | How (what a user does and sees) | Evidence |
|-------|-------|---------|------|---------------------------------|----------|
| V1 | AC1, AC2 | cli | e2e | In a temp folder D with a project in the settings and the fake hc: `orq new --project p --playbook feature "x"`. See `D/.orq/tasks/T-0100/STATE`, the worktree under `D/.orq/worktrees/p/`, and hc started with `--cwd D`. | the e2e test |
| V2 | AC3 | cli | e2e | After V1: `orq status` in D shows T-0100; in an empty folder E it shows no task; `orq status --html` in D prints `D/.orq/status.html`. | the e2e test |
| V3 | AC4 | cli | e2e | Set `ORQ_HOME=X ORQ_HOME_REPO=Y`, run `orq new` in D: the task is in `D/.orq`, nothing in X. Put `home = "/x"` in the settings: orq fails and names `home`. | the e2e test |
| V4 | AC5 | cli | driven | grep README, docs/, GLOSSARY.md, .claude/skills/verify-cli, .orqestrai/testing.md and `orq --help` / `orq status --help` for "home repo", "~/.orq", ORQ_HOME. A text search, not app behavior, so no e2e test. | grep output in evidence/ |

## Risk
low: a path change in three commands and two settings removed; no data migration (`~/.orq`
has no tasks). Blast radius: a user who runs orq from another folder, or who has `home` in
the settings file, sees no tasks or an unknown-key error. The user's own tasks already live in
`~/Projects/home/.orq`, where orq runs. Priority: removes the extra Fence rule and makes orq
independent of the home repo.

## Assumptions
- orq is run from the folder that should hold `.orq` (the home repo for this user).
- The user's settings file has no `home` key (checked: none), so nothing breaks for them.

## Impl notes
- W1.2: ADR 0005 is reworded where it named the home repo, `~/.orq` and `ORQ_HOME`, plus the T-0100 line; ADR 0006's SESSION path too. Because AC5 (and Q5: orq is transparent to the home repo) wins over "keeps its text".
- W1.2: `~/.orqestrai` (orq-server's data dir) stays in README and plugin; it is not `~/.orq`.
