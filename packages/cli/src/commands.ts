// The `@orqestrai` commands in comments: `start [text]` on an issue, `status`, and any other text, which is sent
// to the task's session from its pull request. Every answer is a reply in the comment's place. A bot, or an author
// without write access, gets no action and no reply. Task actions are children of the task command (`orq send`,
// `orq status --json`, `orq new`): watch never reads STATE itself.
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Effect, Schema } from "effect"
import { automationsOnGitHub, render } from "./automations.ts"
import type { Comment } from "./comment-feed.ts"
import type { GitHub } from "./github.ts"
import { createTask, type Flags, type Memory, orqRun, taskOfIssue } from "./issue-task.ts"

export type Command = { kind: "start" | "status" | "text"; text: string }

/** The command a comment holds; none when it does not start with `@orqestrai` (or has nothing after it). */
export const parseCommand = (body: string): Command | undefined => {
  const m = /^@orqestrai(?![\w-])\s*([\s\S]*)$/i.exec(body.trim())
  const rest = (m?.[1] ?? "").trim()
  if (m === null || rest === "") return undefined
  const [first = "", ...others] = rest.split(/\s+/)
  const word = first.toLowerCase()
  if (word === "start" || word === "status") return { kind: word, text: others.join(" ") }
  return { kind: "text", text: rest }
}

const PLAIN = "{{title}}\n\n{{body}}\n\n{{url}}"
const NO_TASK = "There is no task here. To start one, write `@orqestrai start` on an issue."
const Item = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  body: Schema.NullOr(Schema.String),
  html_url: Schema.String,
  pull_request: Schema.optional(Schema.Unknown),
})
const Pull = Schema.Struct({ head: Schema.Struct({ ref: Schema.String }) })
const Permission = Schema.Struct({ permission: Schema.String, role_name: Schema.optional(Schema.String) })
const Row = Schema.Struct({ id: Schema.String, step: Schema.String, status: Schema.String, note: Schema.optional(Schema.String) })

const canWrite = (github: GitHub, repo: string, login: string) =>
  github.get(repo, `/repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`, Permission).pipe(
    Effect.map((r) => {
      const p = r.unchanged ? undefined : r.json
      return [p?.permission, p?.role_name].some((v) => v === "admin" || v === "maintain" || v === "write")
    }),
  )

/** The reason a task action failed: what the child said. */
const failure = (r: { stdout: string; stderr: string; code: number }) =>
  (r.stderr.trim() || r.stdout.trim() || `exit ${r.code}`).slice(0, 500)

/** The task's step, status and note (`orq status <id> --json`), or the reason it cannot be had. */
const statusLine = (id: string) =>
  Effect.gen(function* () {
    const r = yield* orqRun(["status", id, "--json"])
    if (r.code !== 0) return failure(r)
    const row = yield* Effect.try({
      try: (): unknown => JSON.parse(r.stdout),
      catch: () => new OrqError({ message: "orq status: not JSON" }),
    })
    const { step, status, note } = yield* Schema.decodeUnknownEffect(Row)(row).pipe(
      Effect.mapError((e) => new OrqError({ message: e.message })),
    )
    return `${id}: step ${step}, status ${status}, note: ${note?.trim() || "(none)"}`
  })

type Item = typeof Item.Type

/** The id of the task the comment is about: a pull request's branch, an issue's ledger or bot comment. */
const taskOf = (github: GitHub, repo: string, item: Item) =>
  Effect.gen(function* () {
    if (item.pull_request === undefined) return yield* taskOfIssue(github, repo, item)
    const pull = yield* github.get(repo, `/repos/${repo}/pulls/${item.number}`, Pull)
    return pull.unchanged ? undefined : /^orq\/(T-\d+)-/.exec(pull.json?.head.ref ?? "")?.[1]
  })

/** `start` on an issue with no task: the first automation's template (a plain one when none), then the free text. */
const startTask = (github: GitHub, flags: Flags, repo: string, project: string, memory: Memory, item: Item, text: string) =>
  Effect.gen(function* () {
    const automations = yield* automationsOnGitHub(github, repo, memory.seen)
    const values = { title: item.title, body: item.body ?? "", url: item.html_url, number: String(item.number), repo }
    const request = [render(automations[0]?.template ?? PLAIN, values), text].filter((t) => t !== "").join("\n\n")
    yield* createTask(github, flags, repo, project, request, item)
  })

/** Answers `command` about `item` in `reply`'s place. */
const answer = (
  github: GitHub,
  flags: Flags,
  repo: string,
  project: string,
  memory: Memory,
  c: Comment,
  item: Item,
  command: Command,
  reply: (text: string) => Effect.Effect<unknown, OrqError>,
) =>
  Effect.gen(function* () {
    const onPull = item.pull_request !== undefined
    if (onPull && command.kind === "start") return yield* reply("A task starts from an issue: write `@orqestrai start` on the issue.")
    const task = yield* taskOf(github, repo, item)
    if (task === undefined && command.kind === "start")
      return yield* startTask(github, flags, repo, project, memory, item, command.text).pipe(
        Effect.catch((e) => reply(`orqestrai could not start a task: ${e.message}`)), // the comment is answered, so it is done
        Effect.asVoid,
      )
    if (task === undefined) return yield* reply(NO_TASK)
    if (command.kind !== "text" || !onPull) return yield* reply(yield* statusLine(task))
    const sent = yield* orqRun(["send", task, `@${c.login} on ${item.html_url}: ${command.text}`])
    // the send has run, so the command is handled: a reply that fails is dropped, never retried (it would send again)
    yield* reply(sent.code === 0 ? `sent to ${task}'s session.` : failure(sent)).pipe(Effect.catch(() => Effect.void))
  })

/** Replies to the comment: in its thread when it is inline, else as an issue comment. */
export const replyTo = (github: GitHub, repo: string, c: Comment, text: string) =>
  github.post(repo, c.inline ? `/repos/${repo}/pulls/${c.number}/comments/${c.id}/replies` : `/repos/${repo}/issues/${c.number}/comments`, {
    body: text,
  })

/** Handles one comment: nothing for a bot, a non-command or an author without write access. */
export const handleComment = (github: GitHub, flags: Flags, repo: string, project: string, memory: Memory, c: Comment) =>
  Effect.gen(function* () {
    const command = c.login.endsWith("[bot]") ? undefined : parseCommand(c.body)
    if (command === undefined || !(yield* canWrite(github, repo, c.login))) return
    const fetched = yield* github.get(repo, `/repos/${repo}/issues/${c.number}`, Item)
    const item = fetched.unchanged ? undefined : fetched.json
    if (item !== undefined) yield* answer(github, flags, repo, project, memory, c, item, command, (text) => replyTo(github, repo, c, text))
  })
