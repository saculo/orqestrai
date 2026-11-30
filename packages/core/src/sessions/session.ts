// Opens and closes a task's session through the three session ports.
import { Effect } from "effect"
import { Harness } from "./harness.ts"
import { SessionHost } from "./host.ts"
import { Sandbox } from "./sandbox.ts"

/** Start the task's session: trust the worktree first (also for the hand command and a space that
 * is not open), then the host opens the harness's command inside the sandbox. */
export const openSession = (id: string, worktree: string, base: string, space: string) =>
  Effect.gen(function* () {
    const harness = yield* Harness
    const sandbox = yield* Sandbox
    const host = yield* SessionHost
    yield* harness.trust(worktree)
    return yield* host.open({ id, worktree, space, argv: sandbox.wrap(harness.command({ id, worktree, base })) })
  })

/** Ends the task's session and removes its terminal, if it has one. */
export const closeSession = (id: string) =>
  Effect.gen(function* () {
    return yield* (yield* SessionHost).close(id)
  })
