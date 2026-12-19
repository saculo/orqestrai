// `orq status`: reads the task folders, prints the rows once, or redraws them every 2 s on a terminal (`q` exits), or writes the HTML page.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { parseState } from "@orqestrai/core/tasks/state.ts"
import { type Row, statusRows, type TaskEntry } from "@orqestrai/core/tasks/status.ts"
import { statusHtml, statusText } from "@orqestrai/core/tasks/status-view.ts"
import { Clock, Console, Effect } from "effect"

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** One folder of tasks/: STATE parsed, or the reason it cannot be. A folder with no readable STATE does not stop the others. */
const readEntry = (tasksDir: string, id: string): TaskEntry => {
  const file = join(tasksDir, id, "STATE")
  try {
    return { id, since: statSync(file).mtimeMs, state: parseState(readFileSync(file, "utf8")) }
  } catch (e) {
    const missing = !existsSync(file)
    return { id, since: 0, state: { ok: false, reason: missing ? "STATE is missing" : `STATE cannot be read (${message(e)})` } }
  }
}

const entries = (orqRoot: string) =>
  Effect.try({
    try: () => {
      const dir = join(orqRoot, "tasks")
      if (!existsSync(dir)) return []
      return readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^T-\d+$/.test(d.name))
        .map((d) => readEntry(dir, d.name))
    },
    catch: (e) => new OrqError({ message: `cannot read the tasks in ${orqRoot}: ${message(e)}` }),
  })

/** The rows now: folders read, filtered and sorted at the current time. */
const rows = Effect.gen(function* () {
  const { orqRoot } = yield* OrqConfig
  return statusRows(yield* entries(orqRoot), yield* Clock.currentTimeMillis)
})

/** Writes the page and returns its path. */
export const writeHtml = Effect.gen(function* () {
  const { orqRoot } = yield* OrqConfig
  const path = join(orqRoot, "status.html")
  const page = statusHtml(yield* rows)
  yield* Effect.try({
    try: () => writeFileSync(path, page),
    catch: (e) => new OrqError({ message: `cannot write ${path}: ${message(e)}` }),
  })
  return path
})

/** Resolves when the user presses q (or Ctrl-C, which raw mode no longer turns into a signal). */
const quit = Effect.promise(
  () =>
    new Promise<void>((resolve) => {
      process.stdin.on("data", (d) => {
        if (d.toString().toLowerCase().includes("q") || d.toString().includes("\x03")) resolve()
      })
    }),
)

const CLEAR = "\u001b[H\u001b[2J"

/** On a terminal: raw stdin for q, redraw every 2 s, the terminal restored on exit. */
const live = Effect.acquireUseRelease(
  Effect.sync(() => {
    process.stdin.setRawMode(true)
    process.stdin.resume()
  }),
  () =>
    Effect.raceFirst(
      quit,
      Effect.forever(
        Effect.gen(function* () {
          yield* Console.log(`${CLEAR}${statusText(yield* rows)}\n\nq: quit`)
          yield* Effect.sleep("2 seconds")
        }),
      ),
    ),
  () =>
    Effect.sync(() => {
      process.stdin.setRawMode(false)
      process.stdin.pause()
    }),
)

/** One task's row, at any age; an unknown id is an error. */
const one = (id: string) =>
  Effect.gen(function* () {
    const { orqRoot } = yield* OrqConfig
    const entry = (yield* entries(orqRoot)).find((e) => e.id === id)
    const row: Row | undefined = entry && statusRows([entry], entry.since)[0] // since = now: never hidden as old
    if (!row) return yield* Effect.fail(new OrqError({ message: `no task ${id}` }))
    return row
  })

/** `orq status`: the HTML page when `html`, one task when `id` (as JSON when `json`), the live table on a terminal, else the table once. */
export const status = (html: boolean, id?: string, json = false) =>
  Effect.gen(function* () {
    if (json && id === undefined) return yield* Effect.fail(new OrqError({ message: "--json needs a task id" }))
    if (id !== undefined) {
      const row = yield* one(id)
      return yield* Console.log(json ? JSON.stringify(row) : statusText([row]))
    }
    if (html) return yield* Console.log(yield* writeHtml)
    if (process.stdout.isTTY && process.stdin.isTTY) return yield* live
    yield* Console.log(statusText(yield* rows))
  })
