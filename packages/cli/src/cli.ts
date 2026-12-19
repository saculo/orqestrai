// orq: the mechanics of orqestrai. Task ids, state, worktrees, sessions (herdr-core), task files, PR state.
// The workflow lives in skills/. This program does not decide. It only does.

import { existsSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { AgyHarness } from "@orqestrai/core/sessions/adapters/agy/harness.ts"
import { ClaudeCodeHarness } from "@orqestrai/core/sessions/adapters/claude-code/harness.ts"
import { HcSessionHost } from "@orqestrai/core/sessions/adapters/hc/hc.ts"
import { RexSessionHost } from "@orqestrai/core/sessions/adapters/rex/rex.ts"
import { PrefixSandbox } from "@orqestrai/core/sessions/adapters/sandbox-prefix/sandbox.ts"
import { choiceLine } from "@orqestrai/core/sessions/choice.ts"
import { closeSession, openSession } from "@orqestrai/core/sessions/session.ts"
import { headline, OrqError, STATUSES, STEPS, stamp, TaskType, TEMPLATES } from "@orqestrai/core/tasks/domain.ts"
import { TaskStore } from "@orqestrai/core/tasks/store.ts"
import { Console, Effect, Layer, Option } from "effect"
import { Argument, CliError, Command, Flag } from "effect/cli"
import { clean } from "./clean.ts"
import { syncFilesOrWarn } from "./files.ts"
import { baseBranch, projectSpace, topLevel } from "./git.ts"
import { install } from "./init.ts"
import { newTask } from "./new.ts"
import { syncMerged } from "./pr.ts"
import { resumeTask } from "./resume.ts"
import { sendTask } from "./send.ts"
import { choose, sessionFlags, sessionLayer } from "./session-choice.ts"
import { status } from "./status.ts"
import { templates } from "./templates.ts"
import { trigger } from "./trigger.ts"
import { VERSION } from "./version.ts"
import { watch } from "./watch.ts"
import { withState } from "./with-state.ts"

/** The plugin's guard hook and skills start `orq` by name. Without it on PATH they do not run. */
const warnIfNotOnPath = Effect.gen(function* () {
  if (Bun.which("orq")) return
  yield* Console.error("orq: warning: orq is not on PATH, so the plugin's guard hook and skills cannot start it (README, Install)")
})

const init = Command.make("init", {}, () =>
  Effect.gen(function* () {
    const project = yield* topLevel()
    const wrote = yield* install(project, yield* baseBranch(project))
    yield* Console.log(
      wrote ? ".orqestrai/config.toml: written; the quality gate's checks go in AGENTS.md (## Checks)" : ".orqestrai/config.toml: kept",
    )
    yield* Console.log("skills, agents and the guard hook: claude plugin install orq@orqestrai (once per machine)")
    yield* warnIfNotOnPath
  }),
).pipe(Command.withDescription("set up this project: .orqestrai/config.toml"))

const id = Argument.String("id").pipe(Argument.withDescription("task id, e.g. T-0001"))

const playbook = Flag.String("playbook").pipe(
  Flag.withSchema(TaskType),
  Flag.optional,
  Flag.withDescription("the playbook the task runs, e.g. feature (skill playbook-feature)"),
)

const create = Command.make(
  "new",
  {
    project: Flag.String("project").pipe(Flag.withDescription("a project of [projects] in the settings file")),
    playbook: Flag.String("playbook").pipe(Flag.withSchema(TaskType), Flag.withDescription("the playbook the task runs, e.g. feature")),
    ...sessionFlags,
    request: Argument.String("request").pipe(Argument.withDescription("what the task is to do")),
  },
  ({ project, playbook, request, host, agent }) =>
    Effect.gen(function* () {
      const choice = yield* choose({ host, agent }, undefined) // a new task has no record yet
      const { id, worktree, checkout, state } = yield* newTask(project, playbook, request, {
        host: choice.host.value,
        agent: choice.agent.value,
      })
      yield* Console.log(`${id}  ${worktree}`) // before the session: a task is kept when its session cannot start
      yield* Console.log(choiceLine(choice))
      const { cwd } = yield* OrqConfig
      yield* Console.log(
        yield* openSession({ id, playbook, state, worktree }, cwd, yield* projectSpace(checkout)).pipe(
          Effect.provide(sessionLayer(choice)),
        ),
      )
    }),
).pipe(
  Command.withDescription("a task: its STATE, its worktree on a branch from the project's base, and its session in the folder orq runs in"),
)

const resume = Command.make("resume", { id, ...sessionFlags }, ({ id, host, agent }) => resumeTask(id, { host, agent })).pipe(
  Command.withDescription(
    "start the task's session again if it is not running, in the host and with the agent the task recorded (--host, --agent change them); no orq-server",
  ),
)

const send = Command.make("send", { id, text: Argument.String("text") }, ({ id, text }) => sendTask(id, text)).pipe(
  Command.withDescription(
    "type a message into the task's session and press Enter; the session is started first if it is not running; nothing is sent for a MERGED or DROPPED task; no orq-server",
  ),
)

const setState = Command.make(
  "set-state",
  {
    id,
    step: Argument.Literals("step", STEPS).pipe(Argument.withDescription(STEPS.join(" | "))),
    status: Argument.Literals("status", STATUSES).pipe(Argument.withDescription(STATUSES.join(" | "))),
    note: Flag.String("note").pipe(
      Flag.withDefault(""),
      Flag.withDescription("what happened, or the question you wait on (Markdown; its first line is the headline)"),
    ),
    playbook,
  },
  ({ id, step, status, note, playbook }) =>
    Effect.gen(function* () {
      const db = yield* TaskStore
      if (Option.isSome(playbook)) yield* db.setType(id, playbook.value)
      // a longer note is a message: the headline is the state note, the whole text is kept for the dashboard
      const message = note.includes("\n") || status === "WAITING FOR ME" || status === "BLOCKED" ? note : undefined
      yield* db.setState(id, step, status, headline(note), message || undefined)
      const task = yield* db.get(id)
      if (step === "ship") yield* syncMerged([task])
      yield* syncFilesOrWarn(task)
    }),
).pipe(Command.withDescription("record the task's step and status (--note, --playbook); its files go to the server too"), withState)

const setRequest = Command.make("set-request", { id, request: Argument.String("request") }, ({ id, request }) =>
  Effect.gen(function* () {
    const db = yield* TaskStore
    yield* db.setRequest(id, request)
    const task = yield* db.get(id)
    yield* Console.log(`${task.id}  ${task.branch}`)
  }),
).pipe(Command.withDescription("replace a backlog task's request (its title and REQUEST.md)"), withState)

const show = Command.make("show", { id }, ({ id }) =>
  Effect.gen(function* () {
    const db = yield* TaskStore
    yield* syncMerged([yield* db.get(id)])
    const task = yield* db.get(id)
    const fields = Object.entries(task).map(([k, v]) => [k, v instanceof Date ? stamp(v) : String(v)] as const)
    const width = Math.max(...fields.map(([k]) => k.length))
    for (const [k, v] of fields) yield* Console.log(`${k.padStart(width)} = ${v}`)
    for (const l of yield* db.links(id)) yield* Console.log(`link ${l.kind} ${l.ref} (${l.role})`)
    yield* Console.log("")
    for (const e of (yield* db.events(id, 12)).filter((e) => e.kind !== "message").slice(0, 10))
      yield* Console.log(`${stamp(e.at)}  ${e.kind.padEnd(22)}  ${e.detail ?? ""}`)
  }),
).pipe(Command.withDescription("one task and its last events"), withState)

const ls = Command.make("ls", {}, () =>
  Effect.gen(function* () {
    const db = yield* TaskStore
    yield* syncMerged(yield* db.list)
    for (const t of yield* db.list)
      yield* Console.log(`${t.id}  ${t.step.padEnd(6)}  ${t.status.padEnd(14)}  ${t.title.slice(0, 50).padEnd(50)}  ${stamp(t.updated_at)}`)
  }),
).pipe(Command.withDescription("all tasks"), withState)

const statusCmd = Command.make(
  "status",
  {
    id: Argument.String("id").pipe(Argument.withDescription("one task, e.g. T-0001"), Argument.optional),
    html: Flag.Boolean("html").pipe(Flag.withDefault(false), Flag.withDescription("write .orq/status.html and print its path")),
    json: Flag.Boolean("json").pipe(Flag.withDefault(false), Flag.withDescription("one task as JSON (needs an id)")),
  },
  ({ id, html, json }) => status(html, Option.getOrUndefined(id), json),
).pipe(Command.withDescription("the tasks: one row each, what waits on you first; live on a terminal (q quits)"))

const cleanTask = Command.make("clean", { id }, ({ id }) =>
  Effect.gen(function* () {
    for (const line of yield* clean(id)) yield* Console.log(line)
    yield* Console.log(yield* closeSession(id))
  }),
).pipe(
  Command.withDescription("end a merged or dropped task's session, remove its worktree and branch; the task stays in orq ls"),
  withState,
)

const createArtifact = Command.make("create-artifact", { id, name: Argument.Literals("name", TEMPLATES) }, ({ id, name }) =>
  Effect.gen(function* () {
    const out = join(yield* topLevel(), ".orqestrai", "tasks", id, `${name}.md`)
    if (!existsSync(dirname(out))) return yield* new OrqError({ message: `no task folder for ${id} here; are you in its worktree?` })
    if (existsSync(out)) return yield* new OrqError({ message: `${out} exists; edit it instead` })
    writeFileSync(out, templates[name].replaceAll("{{id}}", id))
    yield* Console.log(out)
  }),
).pipe(Command.withDescription("a task file (BRIEF, SPEC, VERIFY, …) from its template"))

const orq = Command.make("orq").pipe(
  Command.withDescription("orqestrai mechanics. The workflow is in the skills."),
  Command.withSubcommands([
    init,
    create,
    resume,
    send,
    statusCmd,
    ls,
    show,
    setState,
    setRequest,
    createArtifact,
    cleanTask,
    trigger,
    watch,
  ]),
)

/** The Harness adapter the `agent` setting names. */
const HarnessLayer = Layer.unwrap(
  Effect.gen(function* () {
    const { agent } = yield* OrqConfig
    return Option.getOrElse(agent, () => "claude") === "agy" ? AgyHarness : ClaudeCodeHarness
  }),
)

/** The SessionHost adapter the `host` setting names: herdr-core (hc) or Rex. */
const HostLayer = Layer.unwrap(
  Effect.gen(function* () {
    const { sessionHost } = yield* OrqConfig
    return Option.getOrElse(sessionHost, () => "herdr") === "rex" ? RexSessionHost : HcSessionHost
  }),
)

/** Where orq picks its session adapters: the agent's harness, the command-prefix sandbox, the session host. */
const SessionLayer = Layer.mergeAll(HarnessLayer, PrefixSandbox, HostLayer)

const AppLayer = SessionLayer.pipe(Layer.provideMerge(OrqConfig.layer.pipe(Layer.provideMerge(BunServices.layer))))

Command.run(orq, { version: VERSION }).pipe(
  Effect.tapError((e) => (CliError.isCliError(e) ? Effect.void : Console.error(`orq: ${e.message}`))),
  Effect.provide(AppLayer),
  BunRuntime.runMain({ disableErrorReporting: true }),
)
