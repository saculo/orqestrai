// `orq new`'s choice of session host and agent: its flags, the order (core's chooseSession) fed from
// the settings and the terminal, and the adapters that choice names.
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { AgyHarness } from "@orqestrai/core/sessions/adapters/agy/harness.ts"
import { ClaudeCodeHarness } from "@orqestrai/core/sessions/adapters/claude-code/harness.ts"
import { HcSessionHost } from "@orqestrai/core/sessions/adapters/hc/hc.ts"
import { RexSessionHost } from "@orqestrai/core/sessions/adapters/rex/rex.ts"
import { PrefixSandbox } from "@orqestrai/core/sessions/adapters/sandbox-prefix/sandbox.ts"
import { chooseSession, type SessionAgent, type SessionChoice, type SessionHost } from "@orqestrai/core/sessions/choice.ts"
import { Effect, Layer, Option } from "effect"
import { Flag } from "effect/cli"

const HOSTS = ["herdr", "rex"] as const
const AGENTS = ["claude", "agy"] as const

/** A flag whose value is one of `allowed`; any other value fails with the allowed ones named. */
const oneOf = <const T extends string>(name: string, allowed: readonly T[]) =>
  Flag.String(name).pipe(
    Flag.filterMap(
      (v) => Option.fromNullishOr(allowed.find((a) => a === v)),
      (v) => `'${v}' is not allowed for --${name}; allowed: ${allowed.join(", ")}`,
    ),
  )

/** `--host` and `--agent`: checked at the boundary, so a bad value fails before a task is made. */
export const sessionFlags = {
  host: oneOf("host", HOSTS).pipe(Flag.optional, Flag.withDescription(`the session host: ${HOSTS.join(" | ")}`)),
  agent: oneOf("agent", AGENTS).pipe(Flag.optional, Flag.withDescription(`the agent: ${AGENTS.join(" | ")}`)),
}

/** The host and the agent: the flags, the task's record (resume), the terminal, the settings, the defaults. */
export const choose = (
  flag: { host: Option.Option<SessionHost>; agent: Option.Option<SessionAgent> },
  record: { host: SessionHost; agent: SessionAgent } | undefined,
) =>
  Effect.gen(function* () {
    const { sessionHost, agent, inHerdr, inRex } = yield* OrqConfig
    return chooseSession({
      flag: { host: Option.getOrUndefined(flag.host), agent: Option.getOrUndefined(flag.agent) },
      record,
      terminal: { herdr: inHerdr, rex: inRex },
      settings: { host: Option.getOrUndefined(sessionHost), agent: Option.getOrUndefined(agent) },
    })
  })

/** The harness, sandbox and session host adapters of a choice. */
export const sessionLayer = (choice: SessionChoice) =>
  Layer.mergeAll(
    choice.agent.value === "agy" ? AgyHarness : ClaudeCodeHarness,
    PrefixSandbox,
    choice.host.value === "rex" ? RexSessionHost : HcSessionHost,
  )
