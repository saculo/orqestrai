// `orq watch`: on the sessions' machine, outside the sandbox. Every ORQ_WATCH_INTERVAL seconds it
// asks GitHub (gh, the machine's login) for the open issues of each [github] repo that carry a
// label one of the project's automation files names (`.orqestrai/automations/*.md` in its
// checkout). Each issue not started yet becomes a task as `orq new` makes it (STATE, worktree,
// session), with the automation's rendered request, and gets a comment with the task's id.
// Like `orq new`, it keeps the tasks in ./.orq and starts the sessions in the folder it runs in.
// Nothing reaches this machine from outside: no webhook, no open port, no orq-server.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { run } from "@orqestrai/core/proc.ts"
import { openSession } from "@orqestrai/core/sessions/session.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Config, Console, Duration, Effect, type Option, Schema } from "effect"
import { Command } from "effect/cli"
import { type Automation, automationsOf, render } from "./automations.ts"
import { projectSpace } from "./git.ts"
import { newTask } from "./new.ts"
import { choose, sessionFlags, sessionLayer } from "./session-choice.ts"

const settings = Config.all({
  interval: Config.Number("ORQ_WATCH_INTERVAL").pipe(Config.withDefault(60)),
})

/** The comment that says an issue has its task; watch also looks for it, so an issue is started once. */
const STARTED = "orqestrai started the task"

type Flags = { host: Option.Option<"herdr" | "rex">; agent: Option.Option<"claude" | "agy"> }

const Issues = Schema.fromJsonString(
  Schema.Array(Schema.Struct({ number: Schema.Number, title: Schema.String, body: Schema.String, url: Schema.String })),
)
type Issue = (typeof Issues.Type)[number]
const Comments = Schema.fromJsonString(Schema.Struct({ comments: Schema.Array(Schema.Struct({ body: Schema.String })) }))

const gh = (args: ReadonlyArray<string>) =>
  run("gh", args).pipe(
    Effect.flatMap((out) =>
      out.code === 0
        ? Effect.succeed(out.stdout)
        : Effect.fail(new OrqError({ message: `gh ${args[0]} ${args[1]}: ${out.stderr.trim()}` })),
    ),
  )

/** The project of a GitHub repo: the [projects] entry whose checkout [github] repos names, else
 * the project named like the repo (saculo/meal-prep → meal-prep). */
const projectOf = (repo: string) =>
  Effect.gen(function* () {
    const { projects, githubRepos } = yield* OrqConfig
    const checkout = githubRepos[repo]
    const byCheckout = Object.entries(projects).find(([, dir]) => checkout !== undefined && dir === checkout)?.[0]
    const byName = repo.split("/").pop() ?? ""
    const project = byCheckout ?? (projects[byName] === undefined ? undefined : byName)
    if (project === undefined) return yield* new OrqError({ message: `no project for ${repo}: add it to [projects]` })
    return project
  })

/** The issues already started: `<url> <task id>` lines in <orq root>/watch/started. */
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

/** Whether the issue already says it has a task (a lost ledger, or another machine). */
const commented = (issue: Issue) =>
  gh(["issue", "view", issue.url, "--json", "comments"]).pipe(
    Effect.flatMap((json) =>
      Schema.decodeUnknownEffect(Comments)(json).pipe(
        Effect.mapError(() => new OrqError({ message: `gh issue view ${issue.url}: its output cannot be read` })),
      ),
    ),
    Effect.map(({ comments }) => comments.some((c) => c.body.includes(STARTED))),
  )

/** Makes the issue a task, records it, tells the issue, opens the session. */
const startIssue = (flags: Flags, repo: string, automation: Automation, issue: Issue) =>
  Effect.gen(function* () {
    const { orqRoot, cwd } = yield* OrqConfig
    const started = ledger(orqRoot)
    if (started.has(issue.url)) return
    if (yield* commented(issue)) return yield* started.add(issue.url, "?")
    const project = yield* projectOf(repo)
    const values = { title: issue.title, body: issue.body, url: issue.url, number: String(issue.number), repo }
    const choice = yield* choose(flags, undefined)
    const session = { host: choice.host.value, agent: choice.agent.value }
    const made = yield* newTask(project, "feature", render(automation.template, values), session)
    yield* started.add(issue.url, made.id) // before anything that can fail: an issue gets one task
    yield* Console.log(`${repo}#${issue.number} → ${made.id}  ${made.worktree}`)
    yield* gh(["issue", "comment", issue.url, "--body", `${STARTED} ${made.id}.`]).pipe(
      Effect.catch((e) => Console.error(`orq watch: ${e.message}`)), // the task stands without its comment
    )
    const opened = { id: made.id, playbook: "feature", state: made.state, worktree: made.worktree }
    yield* Console.log(yield* openSession(opened, cwd, yield* projectSpace(made.checkout)).pipe(Effect.provide(sessionLayer(choice))))
  }).pipe(Effect.catch((e) => Console.error(`orq watch: ${repo}#${issue.number}: ${e.message}`))) // one issue never stops the watch

const decodeIssues = (json: string) =>
  Schema.decodeUnknownEffect(Issues)(json).pipe(
    Effect.mapError(() => new OrqError({ message: "gh issue list: its output cannot be read" })),
  )

/** One look at one repo: each label its automations name, its open issues with that label. */
const pollRepo = (flags: Flags, repo: string, checkout: string) =>
  Effect.gen(function* () {
    for (const automation of yield* automationsOf(checkout))
      for (const label of automation.labels) {
        const json = yield* gh(["issue", "list", "-R", repo, "--label", label, "--state", "open", "--json", "number,title,body,url"])
        for (const issue of yield* decodeIssues(json)) yield* startIssue(flags, repo, automation, issue)
      }
  }).pipe(Effect.catch((e) => Console.error(`orq watch: ${repo}: ${e.message}`))) // the next look tries again

export const watch = Command.make("watch", { ...sessionFlags }, (flags) =>
  Effect.gen(function* () {
    const { interval } = yield* settings
    const { githubRepos } = yield* OrqConfig
    const repos = Object.entries(githubRepos)
    if (repos.length === 0) return yield* new OrqError({ message: "no repos to watch: add them to [github] repos in the settings file" })
    yield* Console.log(`watching ${repos.map(([r]) => r).join(", ")} every ${interval}s for labelled issues`)
    for (;;) {
      for (const [repo, checkout] of repos) yield* pollRepo(flags, repo, checkout)
      yield* Effect.sleep(Duration.seconds(interval))
    }
  }),
).pipe(
  Command.withDescription("start a task for each open GitHub issue with an automation's label in the [github] repos; runs until stopped"),
)
