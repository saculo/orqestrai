// orq watch as the GitHub App: a fake GitHub API (local HTTP server), the fake hc, a real orq process.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq"

type User = { login: string; type: string }
type Comment = { id: number; body: string; user: User; issue_url?: string; pull_request_url?: string; created_at: string; html_url: string }

class FakeGithub {
  issues: Record<
    number,
    { number: number; title: string; body: string; labels: { name: string }[]; state: string; html_url: string; user: User }
  > = {}
  pulls: Record<number, { number: number; head: { ref: string }; html_url: string; state: string; user: User }> = {}
  issueComments: Comment[] = []
  pullComments: Comment[] = []
  permissions: Record<string, string> = {}
  automations: Record<string, string> = {}
  posted: { number: number; body: string; auth: string }[] = []
  requests: { method: string; path: string; auth: string; inm: string }[] = []
  tokensIssued = 0
  nextId = 1000
  server: ReturnType<typeof Bun.serve>
  constructor() {
    this.server = Bun.serve({ port: 0, fetch: (req) => this.handle(req) })
  }
  get url() {
    return `http://127.0.0.1:${this.server.port}`
  }
  stop() {
    this.server.stop(true)
  }
  addIssue(number: number, title: string, labels: string[] = [], body = `body of ${title}`) {
    this.issues[number] = {
      number,
      title,
      body,
      labels: labels.map((name) => ({ name })),
      state: "open",
      html_url: `https://github.com/own/repo/issues/${number}`,
      user: { login: "alice", type: "User" },
    }
  }
  addPull(number: number, ref: string) {
    this.pulls[number] = {
      number,
      head: { ref },
      html_url: `https://github.com/own/repo/pull/${number}`,
      state: "open",
      user: { login: "orqestrai[bot]", type: "Bot" },
    }
  }
  comment(kind: "issue" | "pull", number: number, login: string, body: string, type = "User", ago = 0) {
    const id = this.nextId++
    const c: Comment = {
      id,
      body,
      user: { login, type },
      created_at: (ago ? new Date(Date.now() - ago) : new Date()).toISOString().replace(/\.\d+Z$/, "Z"),
      html_url: `https://github.com/own/repo/${kind === "issue" ? "issues" : "pull"}/${number}#c${id}`,
    }
    if (kind === "issue") {
      c.issue_url = `${this.url}/repos/own/repo/issues/${number}`
      this.issueComments.push(c)
    } else {
      c.pull_request_url = `${this.url}/repos/own/repo/pulls/${number}`
      this.pullComments.push(c)
    }
  }
  withEtag(req: Request, key: string, data: unknown) {
    const etag = `"${Bun.hash(key + JSON.stringify(data))}"`
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } })
    return Response.json(data, { headers: { etag } })
  }
  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: a route table
  async handle(req: Request): Promise<Response> {
    const u = new URL(req.url)
    const p = u.pathname
    const auth = req.headers.get("authorization") ?? ""
    this.requests.push({ method: req.method, path: p + u.search, auth, inm: req.headers.get("if-none-match") ?? "" })
    if (p === "/app") {
      const iss = JSON.parse(Buffer.from(auth.split(".")[1] ?? "", "base64url").toString() || "{}").iss
      if (String(iss) !== "123") return new Response('{"message":"A JSON web token could not be decoded"}', { status: 401 })
      return Response.json({ id: 123, slug: "orqestrai" })
    }
    if (p === "/repos/own/repo/installation") return Response.json({ id: 7 })
    if (p === "/app/installations/7/access_tokens") {
      this.tokensIssued++
      return Response.json({ token: "ghs_inst", expires_at: new Date(Date.now() + 3600e3).toISOString() }, { status: 201 })
    }
    if (!auth.startsWith("token ghs_inst") && !auth.startsWith("Bearer ghs_inst"))
      return new Response('{"message":"bad creds"}', { status: 401 })
    let m = [] as unknown as RegExpMatchArray
    const is = (re: RegExp) => {
      const r = p.match(re)
      if (r) m = r
      return r
    }
    if (p === "/repos/own/repo") return Response.json({ default_branch: "main" })
    if (p === "/repos/own/repo/contents/.orqestrai/automations") {
      return this.withEtag(
        req,
        p,
        Object.keys(this.automations).map((name) => ({ name, type: "file", path: `.orqestrai/automations/${name}` })),
      )
    }
    if (is(/^\/repos\/own\/repo\/contents\/\.orqestrai\/automations\/(.+)$/)) {
      const t = this.automations[m[1] ?? ""]
      if (t === undefined) return new Response("{}", { status: 404 })
      if ((req.headers.get("accept") ?? "").includes("raw")) return new Response(t)
      return Response.json({ name: m[1], type: "file", encoding: "base64", content: Buffer.from(t).toString("base64") })
    }
    if (p === "/repos/own/repo/issues" && req.method === "GET") {
      return this.withEtag(
        req,
        p + u.search,
        Object.values(this.issues).filter((i) => i.state === "open"),
      )
    }
    const since = u.searchParams.get("since") ?? ""
    if (p === "/repos/own/repo/issues/comments")
      return this.withEtag(
        req,
        p + since,
        this.issueComments.filter((c) => c.created_at >= since),
      )
    if (p === "/repos/own/repo/pulls/comments")
      return this.withEtag(
        req,
        p + since,
        this.pullComments.filter((c) => c.created_at >= since),
      )
    if (is(/^\/repos\/own\/repo\/issues\/(\d+)$/)) {
      const i =
        this.issues[Number(m[1])] ??
        (this.pulls[Number(m[1])] && {
          ...this.pulls[Number(m[1])],
          title: "a pr",
          body: "",
          labels: [],
          pull_request: { url: `${this.url}/repos/own/repo/pulls/${m[1]}` },
        })
      return i ? Response.json(i) : new Response("{}", { status: 404 })
    }
    if (is(/^\/repos\/own\/repo\/pulls\/(\d+)$/)) {
      const i = this.pulls[Number(m[1])]
      return i ? Response.json(i) : new Response("{}", { status: 404 })
    }
    if (is(/^\/repos\/own\/repo\/collaborators\/(.+)\/permission$/)) {
      const login = decodeURIComponent(m[1] ?? "")
      const permission = this.permissions[login] ?? "none"
      return Response.json({ permission, role_name: permission, user: { login } })
    }
    if (is(/^\/repos\/own\/repo\/issues\/(\d+)\/comments$/) && req.method === "POST") {
      const body = ((await req.json()) as { body: string }).body
      this.posted.push({ number: Number(m[1]), body, auth })
      return Response.json({ id: this.nextId++, body }, { status: 201 })
    }
    if (is(/^\/repos\/own\/repo\/pulls\/(\d+)\/comments\/(\d+)\/replies$/) && req.method === "POST") {
      const body = ((await req.json()) as { body: string }).body
      this.posted.push({ number: Number(m[1]), body, auth })
      return Response.json({ id: this.nextId++, body }, { status: 201 })
    }
    return new Response('{"message":"fake: not found"}', { status: 404 })
  }
}

const MAIN = join(import.meta.dir, "..", "packages", "cli", "src", "main.ts")
const FAKE_HC = `#!/usr/bin/env bash
printf '%s|%s\\n' "\${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/log"
case "$1" in
  ls)  cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get) cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
  send) if [ -f "$FAKE_HC_DIR/send-fail" ]; then cat "$FAKE_HC_DIR/send-fail" >&2; exit 1; fi ;;
esac
`

const sh = (cwd: string, ...a: string[]) => Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a])

async function until<T>(what: string, f: () => T | undefined | false, ms = 30000): Promise<T> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = f()
    if (v) return v
    await Bun.sleep(100)
  }
  throw new Error(`timeout: ${what}`)
}

describe("orq watch as the GitHub App", () => {
  let T: string
  let gh: FakeGithub
  let procs: ReturnType<typeof Bun.spawn>[]
  const env = (extra: Record<string, string> = {}) => ({
    ...process.env,
    ORQ_CONFIG: join(T, "config.toml"),
    HOME: join(T, "userhome"),
    CLAUDE_CONFIG_DIR: join(T, "claude"),
    ORQ_HC: join(T, "hc"),
    FAKE_HC_DIR: T,
    ORQ_GITHUB_API: gh.url,
    ORQ_WATCH_INTERVAL: "1",
    ...extra,
  })
  const hcLog = () => (existsSync(join(T, "log")) ? readFileSync(join(T, "log"), "utf8") : "")
  const tasks = () => (existsSync(join(T, ".orq/tasks")) ? readdirSync(join(T, ".orq/tasks")).sort() : [])
  const writeConfig = (key = join(T, "key.pem")) =>
    writeFileSync(
      join(T, "config.toml"),
      `[projects]\nproj = "${T}/proj"\n[github]\napp_id = 123\napp_key = "${key}"\nrepos = { "own/repo" = "proj" }\n[watch]\norq = "${process.execPath} ${MAIN}"\n`,
    )
  const watch = (extra: Record<string, string> = {}) => {
    const p = Bun.spawn(ORQ.concat("watch"), {
      cwd: T,
      env: env(extra),
      stdout: Bun.file(join(T, `watch-${procs.length}.out`)),
      stderr: Bun.file(join(T, `watch-${procs.length}.err`)),
    })
    procs.push(p)
    return p
  }
  const watchOut = (i: number) => readFileSync(join(T, `watch-${i}.out`), "utf8") + readFileSync(join(T, `watch-${i}.err`), "utf8")
  const stop = async (p: ReturnType<typeof Bun.spawn>) => {
    p.kill()
    await p.exited
  }

  beforeEach(() => {
    T = mkdtempSync(join(tmpdir(), "orq-w-"))
    procs = []
    gh = new FakeGithub()
    mkdirSync(join(T, "userhome"))
    Bun.spawnSync(["openssl", "genrsa", "-out", join(T, "key.pem"), "2048"], { stderr: "ignore" })
    Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", join(T, "origin.git")])
    Bun.spawnSync(["git", "init", "-q", "-b", "main", join(T, "proj")])
    sh(join(T, "proj"), "commit", "-q", "--allow-empty", "-m", "init")
    sh(join(T, "proj"), "remote", "add", "origin", join(T, "origin.git"))
    sh(join(T, "proj"), "push", "-q", "origin", "main")
    writeFileSync(join(T, "hc"), FAKE_HC, { mode: 0o755 })
    writeFileSync(join(T, "terminals.json"), JSON.stringify({ terminals: [{ address: "t1", where: "proj / 1" }] }))
    writeFileSync(join(T, "get-t1.json"), JSON.stringify({ labels: { "herdr.space": "sp-proj" } }))
    writeConfig()
  })
  afterEach(async () => {
    for (const p of procs) await stop(p)
    gh.stop()
    rmSync(T, { recursive: true, force: true })
  })

  test("AC1 AC2 AC3: a labelled issue starts one task and one window, the bot comments with the installation token", async () => {
    gh.automations["fix.md"] =
      "---\nprovider: github\nevent: issue_labeled\nlabels: [orq]\n---\nFix {{repo}}#{{number}}: {{title}}\n\n{{body}}\n"
    gh.addIssue(5, "Crash on start", ["orq"])
    const p = watch()
    await until("a bot comment", () => gh.posted.length > 0)
    await Bun.sleep(3500) // more rounds: still one task
    expect(tasks().length).toBe(1)
    expect(gh.posted.length).toBe(1)
    expect(gh.posted[0]?.body).toMatch(/orqestrai started the task T-\d+\./)
    expect(gh.posted[0]?.auth).toContain("ghs_inst")
    expect(hcLog().match(/run --bg/g)?.length).toBe(1)
    // every call after the sign-in uses the installation token
    const after = gh.requests.filter((r) => r.path.startsWith("/repos/own/repo/") && r.path !== "/repos/own/repo/installation")
    expect(after.length).toBeGreaterThan(0)
    for (const r of after) expect(r.auth).toContain("ghs_inst")
    // AC2: later GETs send the last ETag
    const issueGets = gh.requests.filter((r) => r.path.startsWith("/repos/own/repo/issues?"))
    expect(issueGets.length).toBeGreaterThan(2)
    expect(issueGets.slice(1).every((r) => r.inm !== "")).toBe(true)
    // after a 304 nothing else is asked: the last round is only conditional GETs
    expect(gh.requests.slice(-4).every((r) => r.method === "GET" && r.inm !== "")).toBe(true)
    await stop(p)
  }, 60000)

  test("AC1: a missing key, an unreadable key and a bad App id stop watch at start and name the setting", async () => {
    writeConfig(join(T, "no-such-key.pem"))
    const r1 = Bun.spawnSync(ORQ.concat("watch"), { cwd: T, env: env() })
    expect(r1.exitCode).not.toBe(0)
    expect(r1.stderr.toString() + r1.stdout.toString()).toMatch(/app_key/)
    writeConfig(join(T, "origin.git", "HEAD")) // readable, but not a key
    const r2 = Bun.spawnSync(ORQ.concat("watch"), { cwd: T, env: env() })
    expect(r2.exitCode).not.toBe(0)
    expect(r2.stderr.toString() + r2.stdout.toString()).toMatch(/app_key/)
    writeConfig()
    const cfg = readFileSync(join(T, "config.toml"), "utf8").replace("app_id = 123", "app_id = 999")
    writeFileSync(join(T, "config.toml"), cfg)
    // async: the fake runs in this process; the fake answers /app with 401 unless the App id is 123
    const r3 = Bun.spawn(ORQ.concat("watch"), { cwd: T, env: env(), stdout: "pipe", stderr: "pipe" })
    expect(await r3.exited).not.toBe(0)
    expect((await new Response(r3.stderr).text()) + (await new Response(r3.stdout).text())).toMatch(/app_id/)
  }, 60000)

  test("AC4 AC5 AC6 AC7 AC8 AC9: commands from collaborators are handled once; readers, bots and other text get nothing", async () => {
    gh.addIssue(8, "Plain issue")
    gh.permissions = { carol: "write", reader: "read", "coderabbitai[bot]": "write" }
    gh.comment("issue", 8, "carol", "@orqestrai start from the past", "User", 3600e3)
    const p = watch()
    await until("started", () => /watching/.test(watchOut(0)))
    await Bun.sleep(1500)
    // no action, no reply: reader, bot, no prefix, prefix not at the start
    gh.comment("issue", 8, "reader", "@orqestrai start nope")
    gh.comment("issue", 8, "coderabbitai[bot]", "@orqestrai start nope", "Bot")
    gh.comment("issue", 8, "carol", "start without the prefix")
    gh.comment("issue", 8, "carol", "hello @orqestrai start")
    await Bun.sleep(3000)
    expect(tasks()).toEqual([])
    expect(gh.posted).toEqual([])

    // AC4: start with free text
    gh.comment("issue", 8, "carol", "@orqestrai start do it\nplease")
    await until("start reply", () => gh.posted.length === 1)
    expect(gh.posted[0]?.body).toContain("T-0100")
    expect(gh.posted[0]?.auth).toContain("ghs_inst")
    expect(tasks()).toEqual(["T-0100"])
    const state = readFileSync(join(T, ".orq/tasks/T-0100/STATE"), "utf8")
    expect(state).toContain("playbook: feature")
    expect(state).toContain("Plain issue")
    expect(state).toContain("body of Plain issue")
    expect(state).toContain("https://github.com/own/repo/issues/8")
    expect(state).toMatch(/do it\s+please/)
    expect(hcLog().match(/run --bg/g)?.length).toBe(1)

    // AC4: again on an issue with a task: id and status, nothing starts
    gh.comment("issue", 8, "carol", "@orqestrai start")
    await until("second reply", () => gh.posted.length === 2)
    expect(gh.posted[1]?.body).toMatch(/T-0100.*TODO/)
    expect(tasks()).toEqual(["T-0100"])
    expect(hcLog().match(/run --bg/g)?.length).toBe(1)

    // AC6: status on the issue and on the PR
    gh.addPull(9, "orq/T-0100-plain-issue")
    gh.comment("issue", 8, "carol", "@orqestrai status")
    gh.comment("issue", 9, "carol", "@orqestrai status")
    await until("status replies", () => gh.posted.length === 4)
    for (const r of gh.posted.slice(2)) expect(r.body).toMatch(/T-0100: step new, status TODO, note/)

    // AC5: a PR conversation comment and an inline comment send once each; the stopped session is resumed first
    gh.comment("issue", 9, "reader", "@orqestrai nope from a reader")
    gh.comment("issue", 9, "carol", "@orqestrai review comments")
    await until("sent 1", () => gh.posted.length === 5)
    expect(gh.posted[4]?.body).toBe("sent to T-0100's session.")
    gh.comment("pull", 9, "carol", "@orqestrai fix this line")
    await until("sent 2", () => gh.posted.length === 6)
    expect(gh.posted[5]?.body).toBe("sent to T-0100's session.")
    const log = hcLog().split("\n")
    const sends = log.filter((l) => l.includes("|send "))
    expect(sends).toEqual([
      "|send orq-t-0100 @carol on https://github.com/own/repo/pull/9: review comments",
      "|send orq-t-0100 @carol on https://github.com/own/repo/pull/9: fix this line",
    ])
    // the fake hc never lists the session as running: each send comes after a resume (a run)
    log.forEach((l, i) => {
      if (l.includes("|send ")) expect(log.slice(0, i).filter((x) => x.includes("|run --bg")).length).toBeGreaterThanOrEqual(2)
      if (l.includes("|send ")) expect(log[i - 1]).toContain("|run --bg")
    })

    // AC7: no task here, a failed send, a merged task
    gh.addPull(10, "feature/no-task")
    gh.comment("issue", 10, "carol", "@orqestrai do something")
    await until("no task reply", () => gh.posted.length === 7)
    expect(gh.posted[6]?.body).toContain("@orqestrai start")
    writeFileSync(join(T, "send-fail"), "terminal exploded")
    gh.comment("issue", 9, "carol", "@orqestrai again")
    await until("failed send reply", () => gh.posted.length === 8)
    expect(gh.posted[7]?.body).toContain("terminal exploded")
    rmSync(join(T, "send-fail"))
    const sendsBefore = hcLog()
      .split("\n")
      .filter((l) => l.includes("|send ")).length
    const st = readFileSync(join(T, ".orq/tasks/T-0100/STATE"), "utf8")
    writeFileSync(join(T, ".orq/tasks/T-0100/STATE"), st.replace("status: TODO", "status: MERGED"))
    gh.comment("issue", 9, "carol", "@orqestrai after merge")
    await until("merged reply", () => gh.posted.length === 9)
    expect(gh.posted[8]?.body).toMatch(/MERGED/)
    expect(
      hcLog()
        .split("\n")
        .filter((l) => l.includes("|send ")).length,
    ).toBe(sendsBefore)

    // AC9: a restart repeats nothing; a command written while stopped is handled once
    await stop(p)
    gh.comment("issue", 8, "carol", "@orqestrai status")
    const p2 = watch()
    await until("catch-up reply", () => gh.posted.length === 10)
    await Bun.sleep(4000)
    expect(gh.posted.length).toBe(10)
    expect(gh.posted[9]?.body).toMatch(/T-0100.*MERGED/)
    expect(tasks()).toEqual(["T-0100"])
    expect(
      hcLog()
        .split("\n")
        .filter((l) => l.includes("|send ")).length,
    ).toBe(sendsBefore)
    await stop(p2)
  }, 120000)
})
