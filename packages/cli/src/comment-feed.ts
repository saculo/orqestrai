// The comments watch has not handled yet: the issue comments (they cover pull request conversations) and the
// review comments of a repo, oldest first. Per repo and kind, ./.orq/watch/ keeps the cursor (the newest
// `created_at` handled) and the ids handled at that moment, so a restart neither repeats nor loses a comment.
// A repo seen for the first time starts from now: older comments are never handled.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Console, Effect, Schema } from "effect"
import { handleComment, replyTo } from "./commands.ts"
import type { GitHub } from "./github.ts"
import type { Flags, Memory } from "./issue-task.ts"

/** One comment, as far as the commands need it. `number` is the issue or pull request it is on. */
export type Comment = { id: number; login: string; body: string; number: number; inline: boolean }

const Raw = Schema.Array(
  Schema.Struct({
    id: Schema.Number,
    body: Schema.NullOr(Schema.String),
    created_at: Schema.String,
    user: Schema.NullOr(Schema.Struct({ login: Schema.String })),
    issue_url: Schema.optional(Schema.String),
    pull_request_url: Schema.optional(Schema.String),
  }),
)
const Cursor = Schema.Struct({ cursor: Schema.String, ids: Schema.Array(Schema.Number) })
type Cursor = typeof Cursor.Type

const KINDS = [
  { kind: "issues", inline: false },
  { kind: "pulls", inline: true },
] as const

/** The cursor of one repo and kind, kept in ./.orq/watch/; the first look makes it "now" (whole seconds, as GitHub's). */
const cursorFile = (orqRoot: string, repo: string, kind: string) => {
  const file = join(orqRoot, "watch", `comments-${repo.replace("/", "_")}-${kind}`)
  const save = (c: Cursor) =>
    Effect.sync(() => {
      mkdirSync(join(orqRoot, "watch"), { recursive: true })
      writeFileSync(file, JSON.stringify(c))
    })
  const load = Effect.gen(function* () {
    if (!existsSync(file)) {
      const first = { cursor: `${new Date().toISOString().slice(0, 19)}Z`, ids: [] }
      yield* save(first)
      return first
    }
    return yield* Effect.try({
      try: () => Schema.decodeUnknownSync(Cursor)(JSON.parse(readFileSync(file, "utf8"))),
      catch: (e) => new OrqError({ message: `${file}: ${String(e)}` }),
    })
  })
  return { load, save }
}

type Raw = (typeof Raw.Type)[number]

/** The comment as the commands need it; none for a deleted user or a comment on no issue. */
const toComment = (c: Raw, inline: boolean): Comment | undefined => {
  const number = Number(/(\d+)$/.exec((inline ? c.pull_request_url : c.issue_url) ?? "")?.[1])
  return c.user === null || Number.isNaN(number) ? undefined : { id: c.id, login: c.user.login, body: c.body ?? "", number, inline }
}

/** The cursor after `c`: its time, and the ids handled at that time. */
const after = (state: Cursor, c: Raw): Cursor =>
  c.created_at > state.cursor ? { cursor: c.created_at, ids: [c.id] } : { ...state, ids: [...state.ids, c.id] }

const ATTEMPTS = 3

/** A failed command is tried again at the next look; after the last attempt it is answered with the reason and counts as handled. */
const giveUpOrRetry = (github: GitHub, repo: string, memory: Memory, key: string, c: Comment, e: OrqError) =>
  Effect.gen(function* () {
    const failed = (memory.failures.get(key) ?? 0) + 1
    memory.failures.set(key, failed)
    if (failed < ATTEMPTS) return yield* e
    yield* Console.error(`orq watch: ${repo}: comment ${c.id} given up: ${e.message}`)
    yield* replyTo(github, repo, c, `orqestrai could not handle this command: ${e.message}`).pipe(
      Effect.catch(() => Effect.void), // a failing reply is dropped: the command is done either way
    )
  })

/** One kind of one repo: what is new since the cursor goes to the command handler, one by one. */
const feed = (github: GitHub, flags: Flags, repo: string, project: string, memory: Memory, k: (typeof KINDS)[number]) =>
  Effect.gen(function* () {
    const { orqRoot } = yield* OrqConfig
    const store = cursorFile(orqRoot, repo, k.kind)
    let state = yield* store.load
    const path = `/repos/${repo}/${k.kind}/comments?since=${encodeURIComponent(state.cursor)}&sort=created&direction=asc&per_page=100`
    const got = yield* github.get(repo, path, Raw, memory.etags.get(path))
    if (got.unchanged) return
    for (const c of got.json ?? []) {
      if (c.created_at < state.cursor || state.ids.includes(c.id)) continue
      const comment = toComment(c, k.inline)
      if (comment !== undefined)
        yield* handleComment(github, flags, repo, project, memory, comment).pipe(
          Effect.catch((e) => giveUpOrRetry(github, repo, memory, `${k.kind}/${c.id}`, comment, e)),
        )
      state = after(state, c)
      yield* store.save(state) // after the command: a crash in it repeats it, never loses it
    }
    if (got.etag !== undefined) memory.etags.set(path, got.etag)
  }).pipe(Effect.catch((e: OrqError) => Console.error(`orq watch: ${repo}: comments: ${e.message}`))) // the next look tries again

/** One look at the new comments of a repo. */
export const pollComments = (github: GitHub, flags: Flags, repo: string, project: string, memory: Memory) =>
  Effect.gen(function* () {
    for (const k of KINDS) yield* feed(github, flags, repo, project, memory, k)
  })
