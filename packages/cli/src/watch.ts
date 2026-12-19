// `orq watch`: runs as the GitHub App (the `orqd` user on the real machine). Every ORQ_WATCH_INTERVAL
// seconds it looks, for each [github] repo, at the open issues with a label one of the repo's
// automation files names (`.orqestrai/automations/*.md` on GitHub). Each issue not started yet
// becomes a task: watch runs `<[watch] orq> new --project <project> ...` as a child, which makes the
// STATE and worktree and opens the session, and the bot comments on the issue with the task's id.
// Every GET sends the last ETag; a 304 means nothing changed and nothing more is done.
// Watch's own state, the ledger of started issues, is in ./.orq/watch/. No webhook, no open port.
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Config, Console, Duration, Effect } from "effect"
import { Command } from "effect/cli"
import { type Automation, type AutomationsSeen, automationsOnGitHub, render } from "./automations.ts"
import { pollComments } from "./comment-feed.ts"
import { type GitHub, gitHubApp } from "./github.ts"
import { createTask, type Flags, type Issue, Issues, type Memory, taskOfIssue } from "./issue-task.ts"
import { sessionFlags } from "./session-choice.ts"

const settings = Config.all({
  interval: Config.Number("ORQ_WATCH_INTERVAL").pipe(Config.withDefault(15)),
})

/** Makes the issue a task unless it has one. */
const makeTask = (github: GitHub, flags: Flags, repo: string, project: string, automation: Automation, issue: Issue) =>
  Effect.gen(function* () {
    if ((yield* taskOfIssue(github, repo, issue)) !== undefined) return
    const values = { title: issue.title, body: issue.body ?? "", url: issue.html_url, number: String(issue.number), repo }
    yield* createTask(github, flags, repo, project, render(automation.template, values), issue)
  })

/** Starts the issue's task; false when it failed (logged: one issue never stops the watch). */
const startIssue = (github: GitHub, flags: Flags, repo: string, project: string, automation: Automation, issue: Issue) =>
  makeTask(github, flags, repo, project, automation, issue).pipe(
    Effect.as(true),
    Effect.catch((e) => Console.error(`orq watch: ${repo}#${issue.number}: ${e.message}`).pipe(Effect.as(false))),
  )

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
    yield* Console.log(`watching ${repos.map(([r]) => r).join(", ")} every ${interval}s for labelled issues and @orqestrai commands`)
    const memory: Memory = {
      etags: new Map<string, string>(),
      seen: new Map<string, AutomationsSeen>(),
      failures: new Map<string, number>(),
    }
    for (;;) {
      for (const [repo, project] of repos) {
        yield* pollRepo(github, flags, repo, project, memory)
        yield* pollComments(github, flags, repo, project, memory)
      }
      yield* Effect.sleep(Duration.seconds(interval))
    }
  }),
).pipe(
  Command.withDescription(
    "as the GitHub App, start a task for each open issue with an automation's label in the [github] repos; runs until stopped",
  ),
)
