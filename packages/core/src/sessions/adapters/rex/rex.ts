// The Rex adapter of the SessionHost port: runs a task's session in a window of the project's Rex
// session. Rex keeps the windows; `rex window new` opens one. The port's `space` is the Rex session's label.

import { Effect, Layer, Schema } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import { OrqConfig } from "../../../config/config.ts"
import { run } from "../../../proc.ts"
import { OrqError } from "../../../tasks/domain.ts"
import { SessionHost, type SessionToOpen } from "../../host.ts"

const shellQuote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`)

/** The exit codes of rex that orq tells apart. 127: env cannot find rex (not installed). 4: the Rex server is not reachable. */
const NOT_FOUND = 127
const NOT_REACHABLE = 4

const rex = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { rex } = yield* OrqConfig
    return yield* run("env", [rex, ...args])
  })

/** The guessed shape of `rex ls --json`; a correction touches only this Schema. */
const Sessions = Schema.fromJsonString(
  Schema.Struct({
    sessions: Schema.Array(Schema.Struct({ label: Schema.String, windows: Schema.Array(Schema.Struct({ label: Schema.String })) })),
  }),
)
const decodeSessions = Schema.decodeUnknownEffect(Sessions)

const notReachable = (hand: string) =>
  new OrqError({ message: `the Rex server is not reachable; start it, or start the task by hand:\n  ${hand}` })

const rexError = (what: string, out: { code: number; stderr: string }) =>
  new OrqError({ message: `${what}: ${out.stderr.trim() || `rex exit ${out.code}`}` })

/** The live sessions with their windows, or undefined when rex is not installed. */
const liveSessions = (hand: string) =>
  Effect.gen(function* () {
    const out = yield* rex(["ls", "--json"])
    if (out.code === NOT_FOUND) return undefined
    if (out.code === NOT_REACHABLE) return yield* notReachable(hand)
    if (out.code !== 0) return yield* rexError("rex ls", out)
    const decoded = yield* decodeSessions(out.stdout).pipe(
      Effect.mapError(() => new OrqError({ message: "rex ls: its output cannot be read" })),
    )
    return decoded.sessions
  })

/** `rex new`: the session of the project, in the folder orq runs in. Returns rex's exit code, 127 when rex is not there. */
const createSession = (space: string, cwd: string) =>
  Effect.gen(function* () {
    const made = yield* rex(["new", space, "--cwd", cwd])
    if (made.code !== 0 && made.code !== NOT_FOUND) return yield* rexError(`cannot create Rex session ${space}`, made)
    return made.code
  })

/** Open the task's window in the project's Rex session (created first if it is not listed), or return the command to run by hand. */
const open = ({ id, cwd, space, argv }: SessionToOpen) =>
  Effect.gen(function* () {
    const hand = `cd ${shellQuote(cwd)} && ${argv.map(shellQuote).join(" ")}`
    const handCommand = `no rex; start the task with:\n  ${hand}`
    const sessions = yield* liveSessions(hand)
    if (sessions === undefined) return handCommand

    const session = sessions.find((s) => s.label === space)
    if (session?.windows.some((w) => w.label === id)) return `${id} is already running in Rex session ${space}`
    if (session === undefined && (yield* createSession(space, cwd)) === NOT_FOUND) return handCommand
    const out = yield* rex(["window", "new", "-s", space, id, "--cwd", cwd, "--focus=false", "--", ...argv])
    if (out.code === NOT_FOUND) return handCommand
    if (out.code === NOT_REACHABLE) return yield* notReachable(hand)
    if (out.code !== 0) return yield* rexError(`cannot start ${id}`, out)
    return `started ${id} in Rex session ${space}`
  })

/** Rex has no known command to close a window: the task's window is left open. */
const close = (id: string) =>
  Effect.gen(function* () {
    const sessions = yield* liveSessions("")
    if (sessions?.some((s) => s.windows.some((w) => w.label === id))) return `${id}: the Rex window is left open; close it in Rex`
    return `${id}: no session running`
  })

/** The Rex adapter. Needs OrqConfig and the process spawner; the effects keep them from the layer's build. */
export const RexSessionHost = Layer.effect(
  SessionHost,
  Effect.gen(function* () {
    const context = yield* Effect.context<OrqConfig | ChildProcessSpawner.ChildProcessSpawner>()
    const provide = <A, E>(e: Effect.Effect<A, E, OrqConfig | ChildProcessSpawner.ChildProcessSpawner>) => Effect.provideContext(e, context)
    return { open: (session) => provide(open(session)), close: (id) => provide(close(id)) }
  }),
)
