// `orq send`: types a message into a task's session, opening the session first if it is not running. No orq-server.
import { sendToSession } from "@orqestrai/core/sessions/session.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Console, Effect, Option } from "effect"
import { resumeTask } from "./resume.ts"
import { sessionLayer } from "./session-choice.ts"

/** Opens the session of task `id` (a running one is left as it is), then sends `text` and submits it.
 * A MERGED or DROPPED task gets nothing. */
export const sendTask = (id: string, text: string) =>
  Effect.gen(function* () {
    const { choice } = yield* resumeTask(id, { host: Option.none(), agent: Option.none() }, true, (state) =>
      state.status === "MERGED" || state.status === "DROPPED"
        ? Effect.fail(new OrqError({ message: `${id} is ${state.status}: nothing is sent` }))
        : Effect.void,
    )
    yield* sendToSession(id, text).pipe(Effect.provide(sessionLayer(choice)))
    yield* Console.log(`sent to ${id}`)
  })
