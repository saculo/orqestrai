// `orq watch`: runs as the GitHub App (the `orqd` user on the real machine). Every ORQ_WATCH_INTERVAL
// seconds it looks, for each [github] repo, at the open issues with a label one of the repo's
// automation files names (`.orqestrai/automations/*.md` on GitHub). Each issue not started yet
// becomes a task: watch runs `<[watch] orq> new --project <project> ...` as a child, which makes the
// STATE and worktree and opens the session, and the bot comments on the issue with the task's id.
// Every GET sends the last ETag; a 304 means nothing changed and nothing more is done.
// Watch's own state, the ledger of started issues, is in ./.orq/watch/. No webhook, no open port.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Config, Console, Duration, Effect, Option, Schema } from "effect"
import { Command } from "effect/cli"
import { type Automation, type AutomationsSeen, automationsOnGitHub, render } from "./automations.ts"
import { type GitHub, gitHubApp } from "./github.ts"
import { sessionFlags } from "./session-choice.ts"

const settings = Config.all({
  interval: Config.Number("ORQ_WATCH_INTERVAL").pipe(Config.withDefault(15)),
})

/** The comment that says an issue has its task; watch also looks for it, so an issue is started once. */
const STARTED = "orqestrai started the task"

type Flags = { host: Option.Option<string>; agent: Option.Option<string> }
const Issues = Schema.Array(
  Schema.Struct({
    number: Schema.Number,
    title: Schema.String,
    body: Schema.NullOr(Schema.String),
    html_url: Schema.String,
    pull_request: Schema.optional(Schema.Unknown), // the issues list also gives pull requests
  }),
)
type Issue = (typeof Issues.Type)[number]
const Comments = Schema.Array(Schema.Struct({ body: Schema.NullOr(Schema.String) }))

/** The issues already started: `<url> <task id>` lines in ./.orq/watch/started. */
const ledger = (orqRoot: string) => {
  const file = join(orqRoot, "watch", "started")
  return {
    has: (url: string) =>
      existsSync(file) &&
      readFileSync(file, "utf8")
        .split("\n")
        .some((l) => l.split(" ")[0] === url),
    add: (url: string, id: string) =>
      Effect.sync(() => {
        mkdirSync(join(orqRoot, "watch"), { recursive: true })
        appendFileSync(file, `${url} ${id}\n`)
      }),
  }
}

/** Runs `orq new` through the task command. The child gets no key and no token. Its stdout's first line is `<id>  <worktree>`. */
const orqNew = (args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { watchOrq, taskEnv: env } = yield* OrqConfig
    const cmd = [...watchOrq.split(/\s+/).filter((w) => w !== ""), "new", ...args]
    return yield* Effect.tryPromise({
      try: async () => {
        const p = Bun.spawn(cmd, { env, stdout: "pipe", stderr: "pipe" })
        const [stdout, stderr, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
        return { stdout, stderr, code }
      },
      catch: (e) => new OrqError({ message: `cannot run ${cmd[0]}: ${String(e)}` }),
    })
  })

/** Makes the issue a task, records it, tells the issue. */
const makeTask = (github: GitHub, flags: Flags, repo: string, project: string, automation: Automation, issue: Issue) =>
  Effect.gen(function* () {
    const { orqRoot } = yield* OrqConfig
    const started = ledger(orqRoot)
    if (started.has(issue.html_url)) return
    const said = yield* github.get(repo, `/repos/${repo}/issues/${issue.number}/comments?per_page=100`, Comments)
    if (!said.unchanged && (said.json ?? []).some((c) => c.body?.includes(STARTED))) return yield* started.add(issue.html_url, "?")
    const values = { title: issue.title, body: issue.body ?? "", url: issue.html_url, number: String(issue.number), repo }
    const extra = [
      ...Option.match(flags.host, { onNone: () => [], onSome: (h) => ["--host", h] }),
      ...Option.match(flags.agent, { onNone: () => [], onSome: (a) => ["--agent", a] }),
    ]
    const made = yield* orqNew(["--project", project, "--playbook", "feature", ...extra, render(automation.template, values)])
    const id = /^(T-\d+)\s/.exec(made.stdout)?.[1]
    if (id === undefined) return yield* new OrqError({ message: `orq new failed: ${made.stderr.trim() || `exit ${made.code}`}` })
    yield* started.add(issue.html_url, id) // before anything that can fail: an issue gets one task
    yield* Console.log(`${repo}#${issue.number} → ${id}`)
    if (made.code !== 0) yield* Console.error(`orq watch: ${id}: its session did not start: ${made.stderr.trim()}`)
    yield* github.post(repo, `/repos/${repo}/issues/${issue.number}/comments`, { body: `${STARTED} ${id}.` }).pipe(
      Effect.catch((e) => Console.error(`orq watch: ${e.message}`)), // the task stands without its comment
    )
  })

/** Starts the issue's task; false when it failed (logged: one issue never stops the watch). */
const startIssue = (github: GitHub, flags: Flags, repo: string, project: string, automation: Automation, issue: Issue) =>
  makeTask(github, flags, repo, project, automation, issue).pipe(
    Effect.as(true),
    Effect.catch((e) => Console.error(`orq watch: ${repo}#${issue.number}: ${e.message}`).pipe(Effect.as(false))),
  )

type Memory = { etags: Map<string, string>; seen: Map<string, AutomationsSeen> }

/** One label of an automation: its open issues; the ETag is kept only when every issue went well, else the next look asks again. */
const pollLabel = (github: GitHub, flags: Flags, repo: string, project: string, automation: Automation, label: string, memory: Memory) =>
  Effect.gen(function* () {
    const path = `/repos/${repo}/issues?labels=${encodeURIComponent(label)}&state=open`
    const got = yield* github.get(repo, path, Issues, memory.etags.get(path))
    if (got.unchanged) return
    let allDone = true
    for (const issue of (got.json ?? []).filter((i) => i.pull_request === undefined))
      allDone = (yield* startIssue(github, flags, repo, project, automation, issue)) && allDone
    if (got.etag !== undefined && allDone) memory.etags.set(path, got.etag)
  })

/** One look at one repo: each label its automations name. */
const pollRepo = (github: GitHub, flags: Flags, repo: string, project: string, memory: Memory) =>
  Effect.gen(function* () {
    for (const automation of yield* automationsOnGitHub(github, repo, memory.seen))
      for (const label of automation.labels) yield* pollLabel(github, flags, repo, project, automation, label, memory)
  }).pipe(Effect.catch((e) => Console.error(`orq watch: ${repo}: ${e.message}`))) // the next look tries again

export const watch = Command.make("watch", { ...sessionFlags }, (flags) =>
  Effect.gen(function* () {
    const { interval } = yield* settings
    const { githubRepos } = yield* OrqConfig
    const repos = Object.entries(githubRepos)
    if (repos.length === 0) return yield* new OrqError({ message: "no repos to watch: add them to [github] repos in the settings file" })
    const github = yield* gitHubApp
    yield* Console.log(`watching ${repos.map(([r]) => r).join(", ")} every ${interval}s for labelled issues`)
    const memory: Memory = { etags: new Map<string, string>(), seen: new Map<string, AutomationsSeen>() }
    for (;;) {
      for (const [repo, project] of repos) yield* pollRepo(github, flags, repo, project, memory)
      yield* Effect.sleep(Duration.seconds(interval))
    }
  }),
).pipe(
  Command.withDescription(
    "as the GitHub App, start a task for each open issue with an automation's label in the [github] repos; runs until stopped",
  ),
)
