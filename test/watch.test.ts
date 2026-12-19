// `orq watch`: it signs in as the GitHub App, and open issues with an automation's label become tasks
// (made by `orq new` through the task command, with a Rex window) and get a comment from the bot.
// Against a fake GitHub API (test/fake-github.ts), a fake `rex` and the test's own orq as the task command.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { type Call, jwtClaims, startFakeGitHub, TOKEN } from "./fake-github.ts"
import { FAKE_REX, rexSessions } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"

const APP_ID = 123
const AUTOMATION = `---
provider: github
event: issue_labeled
labels: [orq]
---
Fix {{repo}}#{{number}}: {{title}}

{{body}}
`
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
})
let dir: string, app: string, home: string, github: ReturnType<typeof startFakeGitHub>
const watchers: Subprocess[] = []

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}

/** A project checkout with an origin. */
const aProject = (name: string) => {
  const checkout = join(dir, name)
  const origin = join(dir, `${name}.git`)
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], checkout)
  sh(["git", "push", "-q", "origin", "main"], checkout)
  return checkout
}

const config = (repos: Record<string, string>, key = join(dir, "app.pem")) =>
  writeFileSync(
    join(dir, "config.toml"),
    `host = "rex"\n\n[projects]\napp = "${app}"\nother = "${join(dir, "other")}"\n\n[github]\napp_id = ${APP_ID}\napp_key = "${key}"\n` +
      `repos = { ${Object.entries(repos)
        .map(([r, p]) => `"${r}" = "${p}"`)
        .join(", ")} }\n\n[watch]\norq = "${ORQ.join(" ")}"\n`,
  )

const env = () => ({
  ...process.env,
  ORQ_CONFIG: join(dir, "config.toml"),
  ORQ_REX: join(dir, "rex"),
  ORQ_GITHUB_API: github.url,
  ORQ_WATCH_INTERVAL: "0.3",
  FAKE_REX_DIR: dir,
})

const watch = () => {
  const p = Bun.spawn([...ORQ, "watch"], { cwd: home, env: env(), stdout: "pipe", stderr: "pipe" })
  watchers.push(p)
  return p
}

/** An open issue with the label `orq` in the fake repo. */
const issue = (repo: string, n: number) => {
  github.repo(repo).issues.orq = [...(github.repo(repo).issues.orq ?? []), { number: n, title: `Fix thing ${n}`, body: `details ${n}` }]
}
const withAutomation = (repo: string) => {
  github.repo(repo).automations["orq.md"] = AUTOMATION
}

const lines = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").trim().split("\n") : [])
const windows = () => lines("log").filter((l) => l.startsWith("window new"))
const comments = (repo: string, n: number) => github.repo(repo).comments[n] ?? []
const posts = (path: RegExp) => github.calls.filter((c: Call) => c.method === "POST" && path.test(c.path))
const issueGets = () => github.calls.filter((c: Call) => c.method === "GET" && c.path.startsWith("/repos/acme/app/issues?"))

/** Polls `read` until it gives something, or fails after `ms`. */
const eventually = async <T>(read: () => T | undefined | false, ms = 30000): Promise<T> => {
  const deadline = Date.now() + ms
  for (;;) {
    const v = read()
    if (v) return v
    if (Date.now() > deadline) throw new Error("did not happen in time")
    await Bun.sleep(200)
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-watch-"))
  app = aProject("app")
  aProject("other")
  home = join(dir, "homerepo")
  mkdirSync(home)
  writeFileSync(join(dir, "rex"), FAKE_REX)
  chmodSync(join(dir, "rex"), 0o755)
  writeFileSync(join(dir, "app.pem"), privateKey)
  rexSessions(dir, { app: [], other: [] })
  github = startFakeGitHub(publicKey, APP_ID)
  config({ "acme/app": "app" })
})

afterEach(() => {
  for (const w of watchers.splice(0)) w.kill()
  github.stop()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq watch", () => {
  test("B1: it posts with an installation token got from a JWT signed by the App's key", async () => {
    withAutomation("acme/app")
    issue("acme/app", 7)
    watch()
    await eventually(() => comments("acme/app", 7)[0])
    const tokenRequest = posts(/access_tokens$/)[0]
    const claims = jwtClaims(tokenRequest?.authorization.replace(/^Bearer /, "") ?? "", publicKey)
    expect(claims?.iss).toBe(String(APP_ID))
    expect(claims?.exp ?? 0).toBeGreaterThan(Date.now() / 1000)
    expect((claims?.exp ?? 0) - (claims?.iat ?? 0)).toBeLessThanOrEqual(600)
    expect(posts(/issues\/7\/comments$/)[0]?.authorization).toBe(`token ${TOKEN}`)
  }, 60000)

  test("B2: a missing key file stops watch and the message names app_key", async () => {
    config({ "acme/app": "app" }, join(dir, "missing.pem"))
    const w = watch()
    expect(await w.exited).not.toBe(0)
    expect(await new Response(w.stderr as ReadableStream).text()).toContain("app_key")
  }, 60000)

  test("B3: a 304 does nothing more: the next look sends the ETags and makes no POST", async () => {
    withAutomation("acme/app")
    issue("acme/app", 5)
    watch()
    await eventually(() => comments("acme/app", 5)[0])
    await eventually(() => issueGets().filter((c) => c.ifNoneMatch !== undefined).length >= 2)
    const first = issueGets()[0] as Call
    expect(first.ifNoneMatch).toBeUndefined()
    const after = github.calls.slice(github.calls.indexOf(first) + 1)
    const lookAfter = after.slice(after.findIndex((c) => c.path.startsWith("/repos/acme/app/contents")))
    expect(lookAfter.every((c) => c.method === "GET" && c.ifNoneMatch !== undefined)).toBe(true)
    expect(posts(/comments$/)).toHaveLength(1)
  }, 60000)

  test("B4: a labelled issue starts its task once, with one session window and one comment from the bot", async () => {
    withAutomation("acme/app")
    issue("acme/app", 8)
    watch()
    await eventually(() => windows().length > 0)
    await eventually(() => issueGets().length >= 3)
    expect(windows()).toHaveLength(1)
    const status = Bun.spawnSync([...ORQ, "status"], { cwd: home, env: env(), stdout: "pipe", stderr: "pipe" }).stdout.toString()
    const ids = status.match(/T-\d{4}/g) ?? []
    expect(new Set(ids).size).toBe(1)
    expect(comments("acme/app", 8)).toEqual([`orqestrai started the task ${ids[0]}.`])
    const state = readFileSync(join(home, ".orq", "tasks", ids[0] ?? "", "STATE"), "utf8")
    expect(state).toContain("project: app")
    expect(state).toContain("Fix acme/app#8: Fix thing 8")
  }, 60000)

  test("an issue that already says it has a task gets no second one (a lost ledger, another machine)", async () => {
    withAutomation("acme/app")
    issue("acme/app", 9)
    github.repo("acme/app").comments[9] = ["orqestrai started the task T-0042."]
    watch()
    await eventually(() => issueGets().length >= 2)
    expect(windows()).toHaveLength(0)
    expect(posts(/comments$/)).toHaveLength(0)
  }, 60000)

  test("a pull request in the issue list is skipped", async () => {
    withAutomation("acme/app")
    github.repo("acme/app").issues.orq = [{ number: 3, title: "a PR", body: "", pull_request: {} } as never]
    watch()
    await eventually(() => issueGets().length >= 2)
    expect(windows()).toHaveLength(0)
  }, 60000)

  test("a repo whose project is unknown to `orq new` is reported, and the other repos are still watched", async () => {
    config({ "acme/zzz": "nope", "acme/app": "app" })
    for (const r of ["acme/zzz", "acme/app"]) {
      withAutomation(r)
      issue(r, 1)
    }
    const w = watch()
    await eventually(() => windows().length > 0)
    w.kill()
    expect(await new Response(w.stderr as ReadableStream).text()).toContain("unknown project 'nope'")
  }, 60000)
})
