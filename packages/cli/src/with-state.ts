// The state (tasks), given only to the commands that read or write it, through orq-server's client,
// so `orq init`, `orq create-artifact` and `orq guard` never connect.
import { Remote } from "@orqestrai/core/tasks/client.ts"
import { Command } from "effect/cli"

export const withState = <const Name extends string, Input, ContextInput, E, R>(self: Command.Command<Name, Input, ContextInput, E, R>) =>
  Command.provide(self, Remote)
