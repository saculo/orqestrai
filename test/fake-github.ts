// A fake GitHub API for `orq watch`: a local HTTP server (Bun.serve, port 0; orq reads its address
// from ORQ_GITHUB_API). It checks the App's JWT with the test public key, hands out an installation
// token, serves the automations folder, issue lists with ETags (304 when If-None-Match matches) and
// issue comments, and takes comments only with the installation token. It logs every request.
import { createHash, createVerify } from "node:crypto"

export const TOKEN = "ghs_fake_installation_token"
export type Call = { method: string; path: string; authorization: string; ifNoneMatch: string | undefined; body: unknown }
export type FakeIssue = { number: number; title: string; body: string }
export type FakeRepo = { automations: Record<string, string>; issues: Record<string, FakeIssue[]>; comments: Record<number, string[]> }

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
  const repo = (name: string) => (repos[name] ??= { automations: {}, issues: {}, comments: {} })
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
      return automationRoutes(req, r, m[2] ?? "") ?? issueRoutes(req, url, m[1], r, m[2] ?? "", body)
    },
  })
  return { url: `http://localhost:${server.port}`, calls, repo, stop: () => server.stop(true) }
}
