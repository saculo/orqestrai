// `orq resume`: reopen a task's session from its folder (STATE and SESSION). No orq-server.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { choiceLine, type SessionAgent, type SessionHost } from "@orqestrai/core/sessions/choice.ts"
import { openSession } from "@orqestrai/core/sessions/session.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { formatSession, parseSession, parseState, type State } from "@orqestrai/core/tasks/state.ts"
import { Console, Effect, Option } from "effect"
import { projectSpace } from "./git.ts"
import { choose, sessionLayer } from "./session-choice.ts"

const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : undefined)

const say = (quiet: boolean, line: string) => (quiet ? Effect.void : Console.log(line))

/** Opens the session of task `id`. A flag that changed the host or the agent is written to SESSION: it becomes the task's record. */
export const resumeTask = (
  id: string,
  flag: { host: Option.Option<SessionHost>; agent: Option.Option<SessionAgent> },
  quiet = false,
  /** Called with the task's state before the session opens; it can fail to stop the open. */
  check: (state: State) => Effect.Effect<void, OrqError> = () => Effect.void,
) =>
  Effect.gen(function* () {
    const { cwd, orqRoot, projects } = yield* OrqConfig
    const folder = join(orqRoot, "tasks", id)
    const stateText = read(join(folder, "STATE"))
    if (stateText === undefined) return yield* new OrqError({ message: `no task ${id}: ${folder} does not exist` })
    const parsed = parseState(stateText)
    if (!parsed.ok) return yield* new OrqError({ message: `STATE of ${id} is unreadable: ${parsed.reason}` })
    const { state } = parsed
    yield* check(state)
    if (!existsSync(state.worktree)) return yield* new OrqError({ message: `worktree ${state.worktree} is gone` })
    const checkout = projects[state.project]
    if (checkout === undefined) {
      const known = Object.keys(projects).join(", ") || "none"
      return yield* new OrqError({
        message: `unknown project '${state.project}'; known projects: ${known} ([projects] in the settings file)`,
      })
    }
    const sessionText = read(join(folder, "SESSION"))
    const record = sessionText === undefined ? undefined : parseSession(sessionText)
    const choice = yield* choose(flag, record)
    if (Option.isSome(flag.host) || Option.isSome(flag.agent)) {
      writeFileSync(join(folder, "SESSION"), formatSession({ host: choice.host.value, agent: choice.agent.value }))
    }
    yield* say(quiet, choiceLine(choice))
    const session = { id, playbook: state.playbook, state: join(folder, "STATE"), worktree: state.worktree }
    const opened = yield* openSession(session, cwd, yield* projectSpace(checkout)).pipe(Effect.provide(sessionLayer(choice)))
    yield* say(quiet, opened)
    return { choice, state }
  })
