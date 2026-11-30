// orq clean: remove a finished task's worktree and local branch. The task row, its links and
// its events stay. A merged task's files are in the base branch already. A dropped task never
// merges, so what its branch holds is copied to $ORQ_DATA/archive/<repo>/<id>/ first: its task
// folder, and the out-of-scope notes triage wrote, so triage can still find them.
import { cpSync, existsSync, mkdirSync } from "node:fs"
import { basename, isAbsolute, join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { exec, run } from "@orqestrai/core/proc.ts"
import { Harness } from "@orqestrai/core/sessions/harness.ts"
import { OrqError, type Task } from "@orqestrai/core/tasks/domain.ts"
import { TaskStore } from "@orqestrai/core/tasks/store.ts"
import { Effect } from "effect"
import { baseBranch } from "./git.ts"
import { prOf, syncMerged } from "./pr.ts"

const refuse = (message: string) => Effect.fail(new OrqError({ message: `${message} Nothing was removed.` }))
const OUT_OF_SCOPE = ".orqestrai/out-of-scope/"

/** A merged task: every commit on the branch must be in the PR, or clean would lose it. */
const requireInPr = (task: Task, tip: string) =>
  Effect.gen(function* () {
    const pr = yield* prOf(task)
    if (!pr) return yield* refuse(`cannot read the PR of ${task.id} with gh.`)
    if (tip !== pr.headRefOid)
      return yield* refuse(
        `${task.branch} is at ${tip.slice(0, 7)}, the PR at ${pr.headRefOid.slice(0, 7)}: some commits are not in the PR.`,
      )
  })

/** A dropped task: copy what its branch adds to the archive. Refuses a change it would lose. */
const archive = (task: Task, worktree: string | null, home: string) =>
  Effect.gen(function* () {
    if (worktree === null || !existsSync(worktree))
      return yield* refuse(
        `${task.branch} is not merged and its worktree ${worktree ?? "(none)"} is gone, so its files cannot be archived.`,
      )
    const base = yield* baseBranch(task.repo)
    const changed = (yield* exec("git", ["diff", "--name-only", `${base}...${task.branch}`], task.repo)).split("\n").filter(Boolean)
    const folder = `.orqestrai/tasks/${task.id}/`
    const other = changed.filter((f) => !f.startsWith(folder) && !f.startsWith(OUT_OF_SCOPE))
    if (other.length) return yield* refuse(`${task.branch} changes files outside its task folder and ${OUT_OF_SCOPE}: ${other.join(", ")}.`)
    const out = join(home, "archive", basename(task.repo), task.id)
    mkdirSync(out, { recursive: true })
    const files = join(worktree, folder)
    if (existsSync(files)) cpSync(files, out, { recursive: true })
    for (const f of changed.filter((f) => f.startsWith(OUT_OF_SCOPE) && existsSync(join(worktree, f))))
      cpSync(join(worktree, f), join(out, "out-of-scope", f.slice(OUT_OF_SCOPE.length)), { recursive: true })
    return out
  })

/** The branch's tip commit, as `git rev-parse` answers; code 1 when there is no branch to look for. */
const branchTip = (task: Task) =>
  // a GitHub task that never started has a GitHub name as its repo, not a folder: no branch to look for
  isAbsolute(task.repo) && existsSync(task.repo)
    ? run("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${task.branch}`], task.repo)
    : Effect.succeed({ code: 1, stdout: "" })

/** Archives or checks the branch, removes the worktree, untrusts it, and deletes the branch. Returns one line per step. */
const removeAll = (task: Task, tip: { code: number; stdout: string }, home: string) =>
  Effect.gen(function* () {
    const worktree = task.worktree
    const done: string[] = []
    if (tip.code === 0) {
      if (task.status === "MERGED") yield* requireInPr(task, tip.stdout.trim())
      else done.push(`archived ${yield* archive(task, worktree, home)}`)
    }
    if (worktree !== null && existsSync(worktree)) {
      yield* exec("git", ["worktree", "remove", worktree], task.repo)
      done.push(`removed worktree ${worktree}`)
    }
    if (worktree !== null) yield* (yield* Harness).untrust(worktree)
    if (tip.code === 0) {
      yield* exec("git", ["branch", "-D", task.branch], task.repo)
      done.push(`removed branch ${task.branch}`)
    }
    return done
  })

/** Returns what it removed or kept, one line each. */
export const clean = (id: string) =>
  Effect.gen(function* () {
    const { home } = yield* OrqConfig
    const db = yield* TaskStore
    yield* syncMerged([yield* db.get(id)])
    const task = yield* db.get(id)
    if (task.status !== "MERGED" && task.status !== "DROPPED")
      return yield* refuse(`${id} is ${task.status}. orq clean removes only a merged or dropped task.`)

    const tip = yield* branchTip(task)
    // a task that never started has no worktree: nothing on disk
    const worktree = task.worktree
    if (worktree !== null && existsSync(worktree) && (yield* exec("git", ["status", "--porcelain"], worktree)))
      return yield* refuse(`${worktree} has uncommitted changes. Commit or remove them first.`)

    const done = yield* removeAll(task, tip, home)
    yield* db.setState(id, task.step, task.status, `cleaned: ${done.join("; ") || "nothing left to remove"}`)
    return done
  })
