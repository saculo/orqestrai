// `orq watch`: on the sessions' machine, outside the sandbox. Keeps orq-server's start stream
// (GET /starts, Server-Sent Events) open. Each id it names is a GitHub issue the label trigger
// queued on the server; watch makes it a task as `orq new` does (STATE, worktree, session), marks
// the queued one started, and comments the task's id on the issue. The server sends the waiting
// ones at connect and each new one after; a stream that ends or goes quiet is opened again.
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { run } from "@orqestrai/core/proc.ts"
import { openSession } from "@orqestrai/core/sessions/session.ts"
import { openStarts } from "@orqestrai/core/tasks/client.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { TaskStore } from "@orqestrai/core/tasks/store.ts"
import { Config, Console, Duration, Effect, Option } from "effect"
import { Command } from "effect/cli"
import { projectSpace } from "./git.ts"
import { newTask } from "./new.ts"
import { choose, sessionFlags, sessionLayer } from "./session-choice.ts"
import { withState } from "./with-state.ts"

/** The server sends a ping every 15 s; no data for this long is a dropped line. */
const QUIET_MS = 45_000

const settings = Config.all({
  retry: Config.Number("ORQ_WATCH_RETRY").pipe(Config.withDefault(2)),
})

type Flags = { host: Option.Option<"herdr" | "rex">; agent: Option.Option<"claude" | "agy"> }

/** The project of a GitHub repo: the [projects] entry whose checkout [github] repos names, else
 * the project named like the repo (saculo/meal-prep → meal-prep). */
const projectOf = (repo: string) =>
  Effect.gen(function* () {
    const { projects, githubRepos } = yield* OrqConfig
    const checkout = githubRepos[repo]
    const byCheckout = Object.entries(projects).find(([, dir]) => checkout !== undefined && dir === checkout)?.[0]
    const byName = repo.split("/").pop() ?? ""
    const project = byCheckout ?? (projects[byName] === undefined ? undefined : byName)
    if (project === undefined) return yield* new OrqError({ message: `no project for ${repo}: add it to [projects] (and [github] repos)` })
    return project
  })

/** The request the trigger stored: REQUEST.md without its front matter. */
const requestOf = (db: TaskStore["Service"], id: string) =>
  db.file(id, "REQUEST.md").pipe(
    Effect.map((bytes) =>
      new TextDecoder()
        .decode(bytes)
        .replace(/^---\n[\s\S]*?\n---\n/, "")
        .trim(),
    ),
  )

/** Tells the issue the id of its task; a failed comment is only reported, the task stands. */
const comment = (issue: string, id: string) =>
  run("gh", ["issue", "comment", issue, "--body", `orqestrai started the task ${id}.`]).pipe(
    Effect.flatMap((out) => (out.code === 0 ? Effect.void : Console.error(`orq watch: comment on ${issue}: ${out.stderr.trim()}`))),
  )

/** Makes the queued task `queued` a task of its own, marks the queued one started, then opens its session. */
const startOne = (flags: Flags) => (queued: string) =>
  Effect.gen(function* () {
    const db = yield* TaskStore
    const task = yield* db.get(queued)
    if (task.worktree !== null) return // already started: another watcher, or a duplicate id
    const issue = (yield* db.links(queued)).find((l) => l.kind === "gh-issue")?.ref
    const project = yield* projectOf(task.repo)
    const playbook = task.type ?? "feature"
    const choice = yield* choose(flags, undefined)
    const made = yield* newTask(project, playbook, yield* requestOf(db, queued), { host: choice.host.value, agent: choice.agent.value })
    yield* db.start(queued, task.repo, made.worktree)
    yield* db.link(queued, "orq-task", made.id, "related")
    yield* Console.log(`${queued} → ${made.id}  ${made.worktree}`)
    if (issue !== undefined) yield* comment(issue, made.id)
    const { homeRepo } = yield* OrqConfig
    const opened = { id: made.id, playbook, state: made.state, worktree: made.worktree }
    yield* Console.log(yield* openSession(opened, homeRepo, yield* projectSpace(made.checkout)).pipe(Effect.provide(sessionLayer(choice))))
  }).pipe(Effect.catch((e) => Console.error(`orq watch: ${queued}: ${e.message}`))) // one task's failure never stops the watch

/** The ids of the events in `buffer`, and what is left of it. */
const events = (buffer: string) => {
  const parts = buffer.split("\n\n")
  const rest = parts.pop() ?? ""
  return { ids: parts.filter((p) => p.startsWith("data: ")).map((p) => p.slice(6).trim()), rest }
}

const follow = (reader: ReadableStreamDefaultReader<Uint8Array>, start: (id: string) => Effect.Effect<void, never, never>) =>
  Effect.gen(function* () {
    const text = new TextDecoder()
    let buffer = ""
    for (;;) {
      const chunk = yield* Effect.tryPromise({
        try: () => reader.read(),
        catch: (e) => new OrqError({ message: String(e) }),
      }).pipe(Effect.timeout(Duration.millis(QUIET_MS)))
      if (chunk.done) return
      const { ids, rest } = events(buffer + text.decode(chunk.value, { stream: true }))
      buffer = rest
      for (const id of ids) yield* start(id)
    }
  }).pipe(Effect.ensuring(Effect.promise(() => reader.cancel().catch(() => undefined))))

export const watch = Command.make("watch", { ...sessionFlags }, (flags) =>
  Effect.gen(function* () {
    const { retry } = yield* settings
    const { server } = yield* OrqConfig
    const context = yield* Effect.context<Effect.Services<ReturnType<ReturnType<typeof startOne>>>>()
    const start = (id: string) => startOne(flags)(id).pipe(Effect.provideContext(context))
    // no orq-server at the first try is an error; once connected, a dropped line is opened again
    const first = yield* openStarts.pipe(
      Effect.map(Option.some),
      Effect.catch((e) => (e.message.startsWith("no orq-server") ? Effect.fail(e) : Effect.succeed(Option.none()))),
    )
    yield* Console.log(`watching ${server} for issues to start`)
    let reader = first
    for (;;) {
      yield* (Option.isSome(reader) ? Effect.succeed(reader.value) : openStarts).pipe(
        Effect.flatMap((r) => follow(r, start)),
        Effect.catch(() => Effect.void), // a dropped or quiet line: open it again after `retry` seconds
      )
      reader = Option.none()
      yield* Effect.sleep(Duration.seconds(retry))
    }
  }),
).pipe(
  Command.withDescription("start a task for each GitHub issue the label trigger queued on orq-server; reconnects, runs until stopped"),
  withState,
)
