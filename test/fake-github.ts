// A fake GitHub API for `orq watch`: a local HTTP server (Bun.serve, port 0; orq reads its address
// from ORQ_GITHUB_API). It checks the App's JWT with the test public key, hands out an installation
// token, serves the automations folder, issue lists with ETags (304 when If-None-Match matches) and
// issue comments, and takes comments only with the installation token. It logs every request.
import { createHash, createVerify } from "node:crypto"

export const TOKEN = "ghs_fake_installation_token"
export type Call = { method: string; path: string; authorization: string; ifNoneMatch: string | undefined; body: unknown }
export type FakeIssue = { number: number; title: string; body: string }
/** A comment from a user: on issue or pull request `number` (a review comment when it is inline). */
export type FakeComment = { id: number; number: number; login: string; body: string; created_at: string }
/** An issue, or a pull request when it has a `branch` (its head). */
export type FakeItem = { title: string; body: string; branch?: string }
export type FakeRepo = {
  automations: Record<string, string>
  issues: Record<string, FakeIssue[]>
  /** what the bot wrote: issue number → bodies */
  comments: Record<number, string[]>
  /** login → permission on the repo; a login not here has none */
  permissions: Record<string, string>
  items: Record<number, FakeItem>
  issueComments: FakeComment[]
  reviewComments: FakeComment[]
  /** the bot's replies in review threads */
  replies: { to: number; body: string }[]
  /** issue numbers whose GET answers 500 */
  broken: number[]
  /** issue numbers whose reply (a comment POST) answers 500 */
  brokenReplies: number[]
}

/** The claims of the JWT when its RS256 signature is good for `publicKey`, else undefined. */
export const jwtClaims = (jwt: string, publicKey: string): { iss: string; iat: number; exp: number } | undefined => {
  const [head, claims, sig] = jwt.split(".")
  if (!head || !claims || !sig) return undefined
  const ok = createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(publicKey, Buffer.from(sig, "base64url"))
  return ok ? JSON.parse(Buffer.from(claims, "base64url").toString()) : undefined
}

export const startFakeGitHub = (publicKey: string, appId: number) => {
  const calls: Call[] = []
  const repos: Record<string, FakeRepo> = {}
  const repo = (name: string) =>
    (repos[name] ??= {
      automations: {},
      issues: {},
      comments: {},
      permissions: {},
      items: {},
      issueComments: [],
      reviewComments: [],
      replies: [],
      broken: [],
      brokenReplies: [],
    })
  let lastId = 100
  /** A user's comment on issue or pull request `number`; GitHub's timestamps are whole seconds. */
  const say = (name: string, c: { number: number; login: string; body: string; inline?: boolean; at?: Date }) => {
    const list = c.inline ? repo(name).reviewComments : repo(name).issueComments
    const created_at = `${(c.at ?? new Date()).toISOString().slice(0, 19)}Z`
    list.push({ id: ++lastId, number: c.number, login: c.login, body: c.body, created_at })
    return lastId
  }
  const json = (v: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(v), init)
  /** The answer with an ETag of its content; 304 when the request's If-None-Match is that ETag. */
  const etagged = (req: Request, v: unknown) => {
    const etag = `"${createHash("sha1").update(JSON.stringify(v)).digest("hex")}"`
    return req.headers.get("if-none-match") === etag ? new Response(null, { status: 304 }) : json(v, { headers: { etag } })
  }
  const automationRoutes = (req: Request, r: FakeRepo, rest: string) => {
    if (rest === "contents/.orqestrai/automations")
      return Object.keys(r.automations).length === 0
        ? json({}, { status: 404 })
        : etagged(
            req,
            Object.keys(r.automations).map((name) => ({ name, type: "file" })),
          )
    const text = r.automations[/^contents\/\.orqestrai\/automations\/(.+)$/.exec(rest)?.[1] ?? ""]
    return text === undefined ? undefined : etagged(req, { encoding: "base64", content: Buffer.from(text).toString("base64") })
  }
  /** The comment lists (newer than `since`, oldest first), the items, the permissions and the replies. */
  const commentRoutes = (req: Request, url: URL, name: string, r: FakeRepo, rest: string, body: unknown) => {
    const since = url.searchParams.get("since") ?? ""
    const listed = (list: FakeComment[], urls: (c: FakeComment) => object) =>
      etagged(
        req,
        list
          .filter((c) => c.created_at >= since)
          .map((c) => ({ id: c.id, body: c.body, created_at: c.created_at, user: { login: c.login }, ...urls(c) })),
      )
    if (rest === "issues/comments") return listed(r.issueComments, (c) => ({ issue_url: `${url.origin}/repos/${name}/issues/${c.number}` }))
    if (rest === "pulls/comments")
      return listed(r.reviewComments, (c) => ({ pull_request_url: `${url.origin}/repos/${name}/pulls/${c.number}` }))
    return itemRoutes(req, name, r, rest, body)
  }
  /** An issue, or a pull request when it has a branch (the `pulls` path then answers too). */
  const itemRoute = (name: string, r: FakeRepo, kind: string, n: number) => {
    const found = r.items[n]
    if (r.broken.includes(n)) return json({ message: "boom" }, { status: 500 })
    if (found === undefined || (kind === "pulls" && found.branch === undefined)) return json({}, { status: 404 })
    return json({
      number: n,
      title: found.title,
      body: found.body,
      html_url: `https://github.com/${name}/${found.branch === undefined ? "issues" : "pull"}/${n}`,
      head: { ref: found.branch },
      ...(found.branch === undefined ? {} : { pull_request: {} }),
    })
  }
  /** One issue or pull request, a user's permission, a reply in a review thread. */
  const itemRoutes = (req: Request, name: string, r: FakeRepo, rest: string, body: unknown) => {
    const item = /^(issues|pulls)\/(\d+)$/.exec(rest)
    if (item !== null) return itemRoute(name, r, item[1] ?? "", Number(item[2]))
    const login = /^collaborators\/([^/]+)\/permission$/.exec(rest)?.[1]
    if (login !== undefined) {
      const permission = r.permissions[login] ?? "none"
      return json({ permission, role_name: permission })
    }
    const reply = /^pulls\/\d+\/comments\/(\d+)\/replies$/.exec(rest)
    if (reply === null || req.method !== "POST") return undefined
    r.replies.push({ to: Number(reply[1]), body: (body as { body: string }).body })
    return json({ id: 1 }, { status: 201 })
  }
  const issueRoutes = (req: Request, url: URL, name: string, r: FakeRepo, rest: string, body: unknown) => {
    if (rest === "issues") {
      const issues = r.issues[url.searchParams.get("labels") ?? ""] ?? []
      return etagged(
        req,
        issues.map((i) => ({ ...i, html_url: `https://github.com/${name}/issues/${i.number}` })),
      )
    }
    const n = Number(/^issues\/(\d+)\/comments$/.exec(rest)?.[1])
    if (Number.isNaN(n)) return json({}, { status: 404 })
    if (req.method === "GET") return json((r.comments[n] ?? []).map((b) => ({ body: b })))
    if (r.brokenReplies.includes(n)) return json({ message: "boom" }, { status: 500 })
    r.comments[n] = [...(r.comments[n] ?? []), (body as { body: string }).body]
    return json({ id: 1 }, { status: 201 })
  }
  /** The App's own calls (the JWT), or undefined for the others. */
  const appRoutes = (path: string, authorization: string) => {
    const unauthorized =
      jwtClaims(authorization.replace(/^Bearer /, ""), publicKey)?.iss === String(appId) ? undefined : json({}, { status: 401 })
    if (path === "/app") return unauthorized ?? json({ slug: "orqestrai" })
    if (/^\/repos\/[^/]+\/[^/]+\/installation$/.test(path)) return unauthorized ?? json({ id: 7 })
    if (path === "/app/installations/7/access_tokens")
      return unauthorized ?? json({ token: TOKEN, expires_at: new Date(Date.now() + 3_600_000).toISOString() }, { status: 201 })
    return undefined
  }
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      const authorization = req.headers.get("authorization") ?? ""
      const text = await req.text()
      const body = text === "" ? undefined : JSON.parse(text)
      const ifNoneMatch = req.headers.get("if-none-match") ?? undefined
      calls.push({ method: req.method, path: url.pathname + url.search, authorization, ifNoneMatch, body })
      const forApp = appRoutes(url.pathname, authorization)
      if (forApp !== undefined) return forApp
      if (authorization !== `token ${TOKEN}`) return json({ message: "Bad credentials" }, { status: 401 })
      const m = /^\/repos\/([^/]+\/[^/]+)\/(.*)$/.exec(url.pathname)
      if (m?.[1] === undefined) return json({}, { status: 404 })
      const r = repo(m[1])
      const rest = m[2] ?? ""
      return automationRoutes(req, r, rest) ?? commentRoutes(req, url, m[1], r, rest, body) ?? issueRoutes(req, url, m[1], r, rest, body)
    },
  })
  return { url: `http://localhost:${server.port}`, calls, repo, say, stop: () => server.stop(true) }
}
