// The Sandbox port: what the session command runs inside. The command-prefix adapter
// (adapters/sandbox-prefix/) implements it.
import { Context } from "effect"

export class Sandbox extends Context.Service<
  Sandbox,
  {
    /** The argv with the sandbox's words in front; unchanged when no sandbox is set. */
    readonly wrap: (argv: ReadonlyArray<string>) => ReadonlyArray<string>
  }
>()("orq/Sandbox") {}
