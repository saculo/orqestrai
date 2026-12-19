// What watch does to an issue: find its task (the ledger of started issues, or the bot's comment on it) and
// make one through the task command. Used by the label look and by `@orqestrai start`.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Console, Effect, type Option, Schema } from "effect"
import type { AutomationsSeen } from "./automations.ts"
import type { GitHub } from "./github.ts"

/** The comment that says an issue has its task; watch also looks for it, so an issue is started once. */
export const STARTED = "orqestrai started the task"

export type Flags = { host: Option.Option<string>; agent: Option.Option<string> }
/** What watch remembers between two looks: the ETags it sent, the automations they gave, and how often a comment's handling failed. */
export type Memory = { etags: Map<string, string>; seen: Map<string, AutomationsSeen>; failures: Map<string, number> }
export const Issues = Schema.Array(
  Schema.Struct({
    number: Schema.Number,
    title: Schema.String,
    body: Schema.NullOr(Schema.String),
    html_url: Schema.String,
    pull_request: Schema.optional(Schema.Unknown), // the issues list also gives pull requests
  }),
)
export type Issue = (typeof Issues.Type)[number]
const Comments = Schema.Array(Schema.Struct({ body: Schema.NullOr(Schema.String) }))

/** The issues already started: `<url> <task id>` lines in ./.orq/watch/started. */
const ledger = (orqRoot: string) => {
  const file = join(orqRoot, "watch", "started")
  return {
    idOf: (url: string) =>
      existsSync(file)
        ? readFileSync(file, "utf8")
            .split("\n")
            .find((l) => l.split(" ")[0] === url)
            ?.split(" ")[1]
        : undefined,
    add: (url: string, id: string) =>
      Effect.sync(() => {
        mkdirSync(join(orqRoot, "watch"), { recursive: true })
        appendFileSync(file, `${url} ${id}\n`)
      }),
  }
}

/** Runs a task action through the task command. The child gets no key and no token. */
export const orqRun = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { watchOrq, taskEnv: env } = yield* OrqConfig
    const cmd = [...watchOrq.split(/\s+/).filter((w) => w !== ""), ...args]
    return yield* Effect.tryPromise({
      try: async () => {
        const p = Bun.spawn(cmd, { env, stdout: "pipe", stderr: "pipe" })
        const [stdout, stderr, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
        return { stdout, stderr, code }
      },
      catch: (e) => new OrqError({ message: `cannot run ${cmd[0]}: ${String(e)}` }),
    })
  })

/** The id of the issue's task: the ledger, else the bot's comment on the issue (then the ledger learns it); none when not started. */
export const taskOfIssue = (github: GitHub, repo: string, issue: Issue) =>
  Effect.gen(function* () {
    const { orqRoot } = yield* OrqConfig
    const started = ledger(orqRoot)
    const known = started.idOf(issue.html_url)
    if (known !== undefined) return known
    const said = yield* github.get(repo, `/repos/${repo}/issues/${issue.number}/comments?per_page=100`, Comments)
    if (said.unchanged) return undefined
    const mine = (said.json ?? []).map((c) => new RegExp(`${STARTED} (T-\\d+)`).exec(c.body ?? "")?.[1]).find((id) => id !== undefined)
    if (mine === undefined && !(said.json ?? []).some((c) => c.body?.includes(STARTED))) return undefined
    yield* started.add(issue.html_url, mine ?? "?")
    return mine ?? "?"
  })

/** Makes the issue a task for `request` (through `orq new`), records it, tells the issue; gives the task's id. */
export const createTask = (github: GitHub, flags: Flags, repo: string, project: string, request: string, issue: Issue) =>
  Effect.gen(function* () {
    const { orqRoot } = yield* OrqConfig
    const extra = [
      ...(flags.host._tag === "Some" ? ["--host", flags.host.value] : []),
      ...(flags.agent._tag === "Some" ? ["--agent", flags.agent.value] : []),
    ]
    const made = yield* orqRun(["new", "--project", project, "--playbook", "feature", ...extra, request])
    const id = /^(T-\d+)\s/.exec(made.stdout)?.[1]
    if (id === undefined) return yield* new OrqError({ message: `orq new failed: ${made.stderr.trim() || `exit ${made.code}`}` })
    yield* ledger(orqRoot).add(issue.html_url, id) // before anything that can fail: an issue gets one task
    yield* Console.log(`${repo}#${issue.number} → ${id}`)
    if (made.code !== 0) yield* Console.error(`orq watch: ${id}: its session did not start: ${made.stderr.trim()}`)
    yield* github.post(repo, `/repos/${repo}/issues/${issue.number}/comments`, { body: `${STARTED} ${id}.` }).pipe(
      Effect.catch((e) => Console.error(`orq watch: ${e.message}`)), // the task stands without its comment
    )
    return id
  })
