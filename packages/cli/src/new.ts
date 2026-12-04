// `orq new`: a task in its own folder. Fetch the base, claim the next number (an atomic mkdir),
// make the worktree, write STATE and SESSION (the session opens after, in cli.ts). A failure after the claim removes the task folder.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { exec, run } from "@orqestrai/core/proc.ts"
import { OrqError, slugify } from "@orqestrai/core/tasks/domain.ts"
import { formatSession, formatState, nextTaskId, type SessionRecord } from "@orqestrai/core/tasks/state.ts"
import { Effect } from "effect"
import { baseBranch } from "./git.ts"

const requireRef = (root: string, ref: string) =>
  run("git", ["rev-parse", "--verify", "--quiet", ref], root).pipe(
    Effect.flatMap((o) => (o.code === 0 ? Effect.void : Effect.fail(new OrqError({ message: `base branch '${ref}' not found` })))),
  )

/** The latest `<base>` of origin, as `origin/<base>`; a failure carries git's message. */
const fetchBase = (root: string, base: string) => exec("git", ["fetch", "--quiet", "origin", base], root)

/** Makes the folder of the next free task id. Another launch may take a number first: mkdir then fails, so try the next. */
const claim = (tasksDir: string) =>
  Effect.try({
    try: () => {
      mkdirSync(tasksDir, { recursive: true })
      for (let skip = 0; ; skip++) {
        const id = nextTaskId(readdirSync(tasksDir), skip)
        try {
          mkdirSync(join(tasksDir, id))
          return id
        } catch (e) {
          if (!(e instanceof Error && "code" in e && e.code === "EEXIST")) throw e
        }
      }
    },
    catch: (e) => new OrqError({ message: `cannot make a task folder in ${tasksDir}: ${e instanceof Error ? e.message : String(e)}` }),
  })

/** Branch and worktree from the latest base: `origin/<base>` after a fetch, the local base when the checkout has no origin. */
const makeWorktree = (checkout: string, branch: string, worktree: string, base: string) =>
  Effect.gen(function* () {
    const hasOrigin = (yield* run("git", ["remote", "get-url", "origin"], checkout)).code === 0
    const from = hasOrigin ? `origin/${base}` : base
    yield* requireRef(checkout, from)
    yield* exec("git", ["worktree", "add", "--quiet", "-b", branch, worktree, from], checkout)
  })

/** Creates the task: its id, worktree, the project's checkout and the path of its STATE. */
export const newTask = (project: string, playbook: string, request: string, session: SessionRecord) =>
  Effect.gen(function* () {
    const { orqHome, projects } = yield* OrqConfig
    const checkout = projects[project]
    if (checkout === undefined) {
      const known = Object.keys(projects).join(", ") || "none"
      return yield* new OrqError({ message: `unknown project '${project}'; known projects: ${known} ([projects] in the settings file)` })
    }
    const base = yield* baseBranch(checkout)
    if ((yield* run("git", ["remote", "get-url", "origin"], checkout)).code === 0) yield* fetchBase(checkout, base)

    const tasksDir = join(orqHome, "tasks")
    const id = yield* claim(tasksDir)
    const folder = join(tasksDir, id)
    const branch = `orq/${id}-${slugify(request)}`
    const worktree = join(orqHome, "worktrees", project, `${id}-${slugify(request)}`)
    yield* Effect.gen(function* () {
      yield* makeWorktree(checkout, branch, worktree, base)
      const state = { project, task: id, playbook, step: "new", status: "TODO", note: "", worktree, branch, request } as const
      writeFileSync(join(folder, "STATE"), formatState(state))
      writeFileSync(join(folder, "SESSION"), formatSession(session))
    }).pipe(Effect.tapError(() => Effect.sync(() => existsSync(folder) && rmSync(folder, { recursive: true, force: true }))))
    return { id, worktree, checkout, state: join(folder, "STATE") }
  })
