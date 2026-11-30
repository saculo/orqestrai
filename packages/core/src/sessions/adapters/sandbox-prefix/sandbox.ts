// The command-prefix adapter of the Sandbox port: the `sandbox` setting's words go in front of the command.
import { Effect, Layer } from "effect"
import { OrqConfig } from "../../../config/config.ts"
import { Sandbox } from "../../sandbox.ts"

/** The command-prefix adapter, e.g. "fence --" for the Fence sandbox; an empty setting wraps nothing. */
export const PrefixSandbox = Layer.effect(
  Sandbox,
  Effect.gen(function* () {
    const { sandbox } = yield* OrqConfig
    const prefix = sandbox.split(/\s+/).filter(Boolean)
    return { wrap: (argv) => [...prefix, ...argv] }
  }),
)
