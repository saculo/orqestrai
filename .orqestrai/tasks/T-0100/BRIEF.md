---
id: T-0100
status: approved
---

# orq keeps tasks and worktrees in ./.orq of the folder it runs in

**Category:** feature

**Triage check:** Not found. Today the root is `ORQ_HOME`, else `~/.orq` (config `orqHome`),
and task sessions run in a configured home repo (`home` setting / `ORQ_HOME_REPO`, default
`~/Projects/home`). Out-of-scope match: none.

**Current behavior:** orq writes task folders (`tasks/T-NNNN/STATE`, `SESSION`), worktrees
(`worktrees/<project>/T-NNNN-<slug>`) and `status.html` under `ORQ_HOME`, else `~/.orq`. It
starts each task session in the home repo it is configured with. So orq knows a fixed place it
runs in, and writes outside the folder the session starts in.

**Desired behavior:** orq does not know where it runs. Its root is `.orq/` in the current
directory: `orq new`, `orq resume` and `orq status` all use `./.orq`. A task session starts in
the current directory, with the worktree added (`--add-dir`), as now. How to work (which
projects exist, where they are, which repo to add) is knowledge in the folder orq runs in (for
the user: the home repo's CLAUDE.md / AGENTS.md), not in orq. Run from another folder, orq sees
that folder's `.orq` only; that is expected.

**Who sees it:** the user, at the next `orq new` / `orq status` / `orq resume` run from the home
repo; tests and the verify-cli skill, which set up a temp folder instead of `ORQ_HOME`.

**Scope:**
- Root = `./.orq` of the current directory. Remove `ORQ_HOME`.
- Task sessions start in the current directory. Remove the `home` setting and `ORQ_HOME_REPO`
  (Q10). Trust entries go to the current directory.
- Tests and verify-cli: use a temp current directory.
- Docs: orqestrai no longer names a home repo. README, `docs/state.md` (paths and the
  example), GLOSSARY (remove the Home repo term; update Task session, Harness, STATE), the
  verify-cli skill, the `status --html` help text, code comments and test names. One line in ADR 0005 that the root is now `./.orq`
  of the folder orq runs in (T-0100).

**Out of scope:**
- Per-project task numbers (numbers stay as now: highest folder in `./.orq/tasks` plus one).
- Moving `[projects]` paths out of the settings file (orq still needs a project's checkout to
  make a worktree).
- Any check or edit of `.gitignore` for `.orq/`.
- Migration: `~/.orq` has no tasks.
- orq-skills (another repo): its references that name a home repo or `~/.orq` are a follow-up there.
- DESIGN.md's note on the author's own setup.
- Old task files under `.orqestrai/tasks/` keep their old paths; they are history.

**Open decisions:** none.

**Decisions:**
- Q1 Proceed: yes, feature.
- Q2 Default root: "in the current directory, ./.orq".
- Q3 Precedence: not needed; no override (see Q8).
- Q4 Settings key for the root: none; no separate root concept.
- Q5 ADRs: orq must not depend on the home repo; ADR text says only "the folder orq runs in".
- Q6 Ignore check: no answer; no check assumed.
- Q7 Where things live: the home repo holds skills, project paths and how-to-work knowledge;
  project repos hold their own skills, context, glossary; task files are per project (in the
  worktree); worktrees may live in the home repo or per project; a session works on a repo via
  `--add-dir`.
- Q8 Drop ORQ_HOME: yes.
- Q9 Scope: too much; orq and orq-skills must not know where they run. Root = `./.orq`;
  per-project numbering is not part of this task.
- Q10 Session starts in the current directory; `home` / ORQ_HOME_REPO removed: yes. orq must work
  with no home repo at all; knowledge of the setup lives only in the home repo.

**Assumptions:**
- Q6: orq does not check or edit `.gitignore`.
- orq is run from the home repo; the home repo ignores `.orq/` (home PR #2).
