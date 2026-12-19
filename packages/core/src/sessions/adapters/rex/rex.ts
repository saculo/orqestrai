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

/** `rex ls --json`: the sessions, without their windows. */
const Sessions = Schema.fromJsonString(
  Schema.Struct({ sessions: Schema.Array(Schema.Struct({ session_id: Schema.String, label: Schema.optional(Schema.String) })) }),
)
const decodeSessions = Schema.decodeUnknownEffect(Sessions)

/** `rex window ls -s <session> --json`: the windows of one session. */
const Windows = Schema.fromJsonString(
  Schema.Struct({ windows: Schema.Array(Schema.Struct({ window_id: Schema.String, label: Schema.optional(Schema.String) })) }),
)
const decodeWindows = Schema.decodeUnknownEffect(Windows)

const notReachable = (hand: string) =>
  new OrqError({
    message: hand
      ? `the Rex server is not reachable; start it, or start the task by hand:\n  ${hand}`
      : "the Rex server is not reachable; start it",
  })

const rexError = (what: string, out: { code: number; stderr: string }) =>
  new OrqError({ message: `${what}: ${out.stderr.trim() || `rex exit ${out.code}`}` })

/** The live sessions, or undefined when rex is not installed. */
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

/** The windows of the session `sessionId`. */
const windowsOf = (sessionId: string, hand: string) =>
  Effect.gen(function* () {
    const out = yield* rex(["window", "ls", "-s", sessionId, "--json"])
    if (out.code === NOT_REACHABLE) return yield* notReachable(hand)
    if (out.code !== 0) return yield* rexError(`rex window ls -s ${sessionId}`, out)
    const decoded = yield* decodeWindows(out.stdout).pipe(
      Effect.mapError(() => new OrqError({ message: `rex window ls -s ${sessionId}: its output cannot be read` })),
    )
    return decoded.windows
  })

/** `rex new`: the session of the project, in the folder orq runs in. Returns rex's exit code, 127 when rex is not there. */
const createSession = (space: string, cwd: string) =>
  Effect.gen(function* () {
    const made = yield* rex(["new", space, "--cwd", cwd])
    if (made.code !== 0 && made.code !== NOT_FOUND) return yield* rexError(`cannot create Rex session ${space}`, made)
    return made.code
  })

/** Where the task's window goes: the listed session's id (a listed session is addressed by its id, so
 * another session with the same label is never used), or the label of the session just created.
 * "running": the task already has a window there. undefined: rex is not installed. */
const targetSession = (id: string, space: string, cwd: string, hand: string) =>
  Effect.gen(function* () {
    const sessions = yield* liveSessions(hand)
    if (sessions === undefined) return undefined
    const session = sessions.find((s) => s.label === space)
    if (session === undefined) return (yield* createSession(space, cwd)) === NOT_FOUND ? undefined : space
    const running = (yield* windowsOf(session.session_id, hand)).some((w) => w.label === id)
    return running ? ("running" as const) : session.session_id
  })

/** Open the task's window in the project's Rex session (created first if it is not listed), or return the command to run by hand. */
const open = ({ id, cwd, space, argv }: SessionToOpen) =>
  Effect.gen(function* () {
    const hand = `cd ${shellQuote(cwd)} && ${argv.map(shellQuote).join(" ")}`
    const handCommand = `no rex; start the task with:\n  ${hand}`
    const target = yield* targetSession(id, space, cwd, hand)
    if (target === undefined) return handCommand
    if (target === "running") return `${id} is already running in Rex session ${space}`
    const out = yield* rex(["window", "new", "-s", target, id, "--cwd", cwd, "--focus=false", "--", ...argv])
    if (out.code === NOT_FOUND) return handCommand
    if (out.code === NOT_REACHABLE) return yield* notReachable(hand)
    if (out.code !== 0) return yield* rexError(`cannot start ${id}`, out)
    return `started ${id} in Rex session ${space}`
  })

/** Ends the task's session: closes its window (labelled with the task id) in whichever Rex session holds it. */
const close = (id: string) =>
  Effect.gen(function* () {
    for (const session of (yield* liveSessions("")) ?? []) {
      const window = (yield* windowsOf(session.session_id, "")).find((w) => w.label === id)
      if (window === undefined) continue
      const closed = yield* rex(["window", "close", "-s", session.session_id, window.window_id])
      if (closed.code !== 0) return yield* rexError(`cannot close the Rex window of ${id}`, closed)
      return `${id}: session ended (Rex window closed)`
    }
    return `${id}: no session running`
  })

/** Types the text into the task's window (found by its label, as close does), then presses Enter. */
const send = (id: string, text: string) =>
  Effect.gen(function* () {
    for (const session of (yield* liveSessions("")) ?? []) {
      const window = (yield* windowsOf(session.session_id, "")).find((w) => w.label === id)
      if (window === undefined) continue
      const where = ["-s", session.session_id, "-w", window.window_id]
      const typed = yield* rex(["send", ...where, text])
      if (typed.code !== 0) return yield* rexError(`cannot send to ${id}`, typed)
      const entered = yield* rex(["send-key", ...where, "enter"])
      if (entered.code !== 0) return yield* rexError(`cannot send to ${id}`, entered)
      return
    }
    return yield* new OrqError({ message: `${id}: no session running in Rex; the message is not sent` })
  })

/** The Rex adapter. Needs OrqConfig and the process spawner; the effects keep them from the layer's build. */
export const RexSessionHost = Layer.effect(
  SessionHost,
  Effect.gen(function* () {
    const context = yield* Effect.context<OrqConfig | ChildProcessSpawner.ChildProcessSpawner>()
    const provide = <A, E>(e: Effect.Effect<A, E, OrqConfig | ChildProcessSpawner.ChildProcessSpawner>) => Effect.provideContext(e, context)
    return { open: (session) => provide(open(session)), close: (id) => provide(close(id)), send: (id, text) => provide(send(id, text)) }
  }),
)
