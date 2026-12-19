// The SessionHost port: where a task's session lives, a terminal that stays alive. The hc
// adapter (adapters/hc/) implements it.
import { Context, type Effect, Schema } from "effect"
import type { OrqError } from "../tasks/domain.ts"

/** The project's Herdr space has no live terminal: the app has to open it. The task is kept. */
export class SpaceNotOpen extends Schema.TaggedError<SpaceNotOpen>()("SpaceNotOpen", {
  space: Schema.String,
  id: Schema.String,
  message: Schema.String,
}) {}

/** A session to open: the task, the folder it runs in, the space it shows in, and the argv to run. */
export interface SessionToOpen {
  readonly id: string
  readonly cwd: string
  readonly space: string
  readonly argv: ReadonlyArray<string>
}

export class SessionHost extends Context.Service<
  SessionHost,
  {
    /** Starts the session, or returns how to start it by hand; a running session is left as it is. */
    readonly open: (session: SessionToOpen) => Effect.Effect<string, OrqError | SpaceNotOpen>
    /** Ends the task's session and removes its terminal, if it has one. */
    readonly close: (id: string) => Effect.Effect<string, OrqError>
    /** Types the text into the task's session and submits it (Enter). */
    readonly send: (id: string, text: string) => Effect.Effect<void, OrqError>
  }
>()("orq/SessionHost") {}
