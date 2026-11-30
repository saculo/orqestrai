// `orq watch`: keeps the server's start stream (GET /starts, Server-Sent Events) open and starts
// each task it names, one at a time, as `orq start` does. The server sends the waiting tasks at
// connect and each new one after; a stream that ends or goes quiet is opened again.
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { openStarts } from "@orqestrai/core/tasks/client.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Config, Console, Duration, Effect, Option } from "effect"
import { Command } from "effect/cli"
import { startTask } from "./task.ts"
import { withState } from "./with-state.ts"

/** The server sends a ping every 15 s; no data for this long is a dropped line. */
const QUIET_MS = 45_000

const settings = Config.all({
  retry: Config.Number("ORQ_WATCH_RETRY").pipe(Config.withDefault(2)),
})

/** Starts one task. Already started (another watcher, the user, a duplicate id) is skipped quietly. */
const startOne = (id: string) =>
  startTask(id).pipe(
    Effect.flatMap(({ task, session }) => Console.log(`${task.id}  ${session.message}`)),
    Effect.catch((e) => (e.message.includes("is already started") ? Effect.void : Console.error(`orq watch: ${id}: ${e.message}`))),
  )

/** The ids of the events in `buffer`, and what is left of it. */
const events = (buffer: string) => {
  const parts = buffer.split("\n\n")
  const rest = parts.pop() ?? ""
  return { ids: parts.filter((p) => p.startsWith("data: ")).map((p) => p.slice(6).trim()), rest }
}

const follow = (reader: ReadableStreamDefaultReader<Uint8Array>) =>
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
      for (const id of ids) yield* startOne(id)
    }
  }).pipe(Effect.ensuring(Effect.promise(() => reader.cancel().catch(() => undefined))))

export const watch = Command.make("watch", {}, () =>
  Effect.gen(function* () {
    const { retry } = yield* settings
    const { server } = yield* OrqConfig
    // no orq-server at the first try is an error; once connected, a dropped line is opened again
    const first = yield* openStarts.pipe(
      Effect.map(Option.some),
      Effect.catch((e) => (e.message.startsWith("no orq-server") ? Effect.fail(e) : Effect.succeed(Option.none()))),
    )
    yield* Console.log(`watching ${server} for tasks to start`)
    let reader = first
    for (;;) {
      yield* (Option.isSome(reader) ? Effect.succeed(reader.value) : openStarts).pipe(
        Effect.flatMap(follow),
        Effect.catch(() => Effect.void),
      )
      reader = Option.none()
      yield* Effect.sleep(Duration.seconds(retry))
    }
  }),
).pipe(Command.withDescription("start each GitHub backlog task as the server names it; reconnects, runs until stopped"), withState)
