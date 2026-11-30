---
name: ship
description: orqestrai ship step. Rebases the task branch onto the base branch, runs the quality gate again, pushes the task branch, opens the PR with a body made from the task files, links it to the task and waits for the user to merge. Loaded by orq:task; do not run it alone.
---

# orqestrai: ship

Input: the task files, with `VERIFY.md` `passed` and `LEARN.md` `applied`. For a research
task (`type` in `orq show` is `research`): `BRIEF.md` approved and the report in
`docs/research/`; no `VERIFY.md` or `LEARN.md`.
Output: a pull request, linked to the task as `gh-pr`. `.orqestrai/tasks/<id>/PR.md`
holds its body.

Load `orq:git`, `orq:principle-prove-it-works`.

## 1. Rebase

1. `git remote` must name a remote. If none: blocked (`orq:task`, Records and
   Messages), headline `**No git remote**`, and stop.
2. `git fetch origin <base>`, then `git rebase origin/<base>`.
3. On a conflict, follow `orq:git`. If the resolution changes behavior, stop:
   ask (`orq:task`, Messages): headline `**Rebase conflict in <files>**`, the conflict as
   the list, and a question with your recommendation.

## 2. Quality gate, again

Run the quality gate, as `orq:verify` step 1 says. The base
branch may have changed under the task.

If a component fails: do not open the PR. Ask (`orq:task`, Messages): headline
`**<command> fails after rebase**`, the last lines of its output, and a question with one
recommended way forward (another impl round, or a fix you name). Stop.

## 3. Write the PR body

Run `orq create-artifact <id> PR` and fill it from the task files. When `PR.md` exists (you ship
again after changes), update it instead: the sections below, from the task files as they
are now. Copy, do not invent:

- **What and why:** from `BRIEF.md`.
- **Acceptance criteria:** each AC from `SPEC.md`, with the verdict and one line of
  evidence from the last round of `VERIFY.md`, and the check's screenshot when it has
  one, linked to the file on the pushed branch:
  `![V1](https://github.com/<owner>/<repo>/blob/<sha>/<path>?raw=true)`.
- **For you to check:** each check from the verification plan with Kind = manual,
  with its steps. These are for the user. Nobody ran them.
- **Verify:** the number of rounds, the last quality gate, what the review found and
  impl fixed.
- **Open findings:** "For the PR body" in `VERIFY.md`.
- **Learn:** the proposals in `LEARN.md`.
- **Decisions** and **Risk:** from `SPEC.md`. Only what a reviewer needs.

**Research task:** `PR.md` has only these sections, copied from the files, and no
acceptance criteria, verify or learn:

- **What and why:** from `BRIEF.md`.
- **Answer** and **Recommendation:** from the report, with a link to it
  (`docs/research/<topic>.md`). Name the claims marked "not proven".

Keep it short. A reviewer reads it in two minutes. Commit it: `docs(<id>): ship`.

## 4. Push and open the PR

1. `git push -u origin HEAD`. If the branch was pushed before and you rebased, use
   `--force-with-lease`. Never push to the base branch.
2. Title: `<type>(<id>): <subject>`, as `orq:git` says for commits. The type of the
   main change.
3. `gh pr create --base <base> --title "<title>" --body-file .orqestrai/tasks/<id>/PR.md`.
4. `orq set-state <id> ship "WAITING FOR ME" --note "<the report>"` (`orq:task`, Messages;
   no question). orq finds the PR by the task's branch and records it. Stop:

   ```
   **PR #12 ready: review and merge** <url>
   - ✅ AC1 ✅ AC2 ✅ AC3 (screenshots in the PR)
   - Manual checks for you: <…, or none>
   - Open findings: <n> (<the most serious, in a few words>)
   ```

## After the PR is open

- **Merge** is the user's. `orq ls` and `orq show` read the PR from GitHub and set the
  task to `MERGED`. Do not set `MERGED` yourself. After the merge, the user runs
  `orq clean <id>`.
- **The user asks for changes** (in this session or as PR comments they point you to):
  treat them like verify findings. Run impl for them, then verify. Run learn only if the
  change taught something new. Then ship again: rebase, gate, push, update `PR.md` (do
  not run `orq create-artifact` again), and the body with
  `gh pr edit <url> --body-file .orqestrai/tasks/<id>/PR.md`.

## Never

- Merge the PR, approve it, or push to the base branch.
- Open the PR when the quality gate fails.
- Require `VERIFY.md` or `LEARN.md` for a research task.
- Put in the PR body a verdict that is not in `VERIFY.md`.
