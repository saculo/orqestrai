// The GitHub App client of `orq watch`: it signs a JWT with the App's key (node:crypto, RS256),
// trades it for an installation token per repo, and makes every other call with that token, so
// what watch writes comes from the App's bot. No dependency: `fetch` and node:crypto.

import { createSign } from "node:crypto"
import { readFileSync } from "node:fs"
import { OrqConfig } from "@orqestrai/core/config/config.ts"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Effect, Schema } from "effect"

/** A conditional GET: `unchanged` when GitHub answered 304 to the ETag sent; `json` is undefined when the path is not there (404). */
export type Fetched<A> = { unchanged: true } | { unchanged: false; etag: string | undefined; json: A | undefined }

/** What watch (and later the comment commands) need from GitHub. `path` starts with /repos/{owner}/{repo}. */
export interface GitHub {
  /** GET with `If-None-Match: etag` when there is one; the answer must fit `schema`. */
  readonly get: <A>(repo: string, path: string, schema: Schema.Decoder<A>, etag?: string) => Effect.Effect<Fetched<A>, OrqError>
  /** POST a JSON body (an issue comment, a reply to a review comment); gives the JSON answer. */
  readonly post: (repo: string, path: string, body: unknown) => Effect.Effect<unknown, OrqError>
}

const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url")
const HEADERS = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "orqestrai" }

/** The App's JWT: issued 60 s in the past (clock drift), valid 9 minutes. */
export const signJwt = (appId: string, key: string, now = Date.now()): string => {
  const iat = Math.floor(now / 1000) - 60
  const header = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claims = b64(JSON.stringify({ iat, exp: iat + 600 - 60, iss: appId }))
  const body = `${header}.${claims}`
  return `${body}.${b64(createSign("RSA-SHA256").update(body).sign(key))}`
}

const fail = (what: string, e: unknown) => new OrqError({ message: `${what}: ${e instanceof Error ? e.message : String(e)}` })

const Installation = Schema.Struct({ id: Schema.Number })
const AccessToken = Schema.Struct({ token: Schema.String, expires_at: Schema.String })

/** The JSON of an answer as `schema` says, or a failure naming `what`. */
const decode = <A>(what: string, schema: Schema.Decoder<A>, json: unknown) =>
  Schema.decodeUnknownEffect(schema)(json).pipe(Effect.mapError((e) => fail(what, `GitHub's answer is not as expected: ${e.message}`)))

const call = (what: string, url: string, init: RequestInit, soft404 = false) =>
  Effect.tryPromise({
    try: async () => {
      const res = await fetch(url, init)
      if (res.status === 304) return { status: 304, etag: undefined, json: undefined }
      const text = await res.text()
      if (res.status === 404 && soft404) return { status: 404, etag: undefined, json: undefined }
      if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`)
      const json: unknown = text === "" ? undefined : JSON.parse(text)
      return { status: res.status, etag: res.headers.get("etag") ?? undefined, json }
    },
    catch: (e) => fail(what, e),
  })

/** Signs in as the App. Stops with a message naming the setting when the key or the App id is bad. */
export const gitHubApp = Effect.gen(function* () {
  const { githubAppId, githubAppKey, githubApi } = yield* OrqConfig
  if (!/^\d+$/.test(githubAppId))
    return yield* new OrqError({ message: "github.app_id is not set: put the GitHub App's id in [github] app_id" })
  if (githubAppKey === "")
    return yield* new OrqError({ message: "github.app_key is not set: put the path of the App's key file in [github] app_key" })
  const key = yield* Effect.try({
    try: () => readFileSync(githubAppKey, "utf8"),
    catch: (e) => fail(`github.app_key: cannot read ${githubAppKey}`, e),
  })
  const jwt = () => signJwt(githubAppId, key)
  const app = (token: string) => ({ ...HEADERS, authorization: token })
  yield* Effect.try({ try: jwt, catch: (e) => fail("github.app_key: not a private key", e) })
  yield* call("github.app_id: GitHub does not take the App id and key", `${githubApi}/app`, { headers: app(`Bearer ${jwt()}`) })

  const tokens = new Map<string, { token: string; renewAt: number }>()
  /** The installation token of the repo; a new one 5 minutes before it ends. */
  const tokenOf = (repo: string) =>
    Effect.gen(function* () {
      const held = tokens.get(repo)
      if (held !== undefined && held.renewAt > Date.now()) return held.token
      const headers = app(`Bearer ${jwt()}`)
      const found = yield* call(`GitHub installation of ${repo}`, `${githubApi}/repos/${repo}/installation`, { headers })
      const { id } = yield* decode(`GitHub installation of ${repo}`, Installation, found.json)
      const made = yield* call(`GitHub token for ${repo}`, `${githubApi}/app/installations/${id}/access_tokens`, {
        method: "POST",
        headers,
      })
      const { token, expires_at } = yield* decode(`GitHub token for ${repo}`, AccessToken, made.json)
      tokens.set(repo, { token, renewAt: Date.parse(expires_at) - 5 * 60_000 })
      return token
    })

  const github: GitHub = {
    get: (repo, path, schema, etag) =>
      Effect.gen(function* () {
        const headers = { ...app(`token ${yield* tokenOf(repo)}`), ...(etag === undefined ? {} : { "if-none-match": etag }) }
        const r = yield* call(`GET ${path}`, `${githubApi}${path}`, { headers }, true)
        if (r.status === 304) return { unchanged: true }
        return { unchanged: false, etag: r.etag, json: r.json === undefined ? undefined : yield* decode(`GET ${path}`, schema, r.json) }
      }),
    post: (repo, path, body) =>
      Effect.gen(function* () {
        const headers = { ...app(`token ${yield* tokenOf(repo)}`), "content-type": "application/json" }
        return (yield* call(`POST ${path}`, `${githubApi}${path}`, { method: "POST", headers, body: JSON.stringify(body) })).json
      }),
  }
  return github
})
