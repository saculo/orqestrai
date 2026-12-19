// Opens and closes a task's session through the three session ports.
import { Effect } from "effect"
import { Harness, type SessionTask } from "./harness.ts"
import { SessionHost } from "./host.ts"
import { Sandbox } from "./sandbox.ts"

/** Start the task's session in `cwd` (the folder orq runs in): trust it first (also for the hand command and a space
 * that is not open), then the host opens the harness's command inside the sandbox. */
export const openSession = (task: SessionTask, cwd: string, space: string) =>
  Effect.gen(function* () {
    const harness = yield* Harness
    const sandbox = yield* Sandbox
    const host = yield* SessionHost
    yield* harness.trust
    return yield* host.open({ id: task.id, cwd, space, argv: sandbox.wrap(harness.command(task)) })
  })

/** Ends the task's session and removes its terminal, if it has one. */
export const closeSession = (id: string) =>
  Effect.gen(function* () {
    return yield* (yield* SessionHost).close(id)
  })

/** Types the text into the task's session and submits it. */
export const sendToSession = (id: string, text: string) =>
  Effect.gen(function* () {
    return yield* (yield* SessionHost).send(id, text)
  })
