// `orq watch` reads the comments of the [github] repos and acts on `@orqestrai` commands from collaborators:
// `start` on an issue, `<text>` and `status` on a task's pull request. Against the fake GitHub, the fake rex
// and the test's own orq as the task command (see test/watch.test.ts for the same setup).
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { startFakeGitHub } from "./fake-github.ts"
import { FAKE_REX, rexSessions } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"

const APP_ID = 123
const REPO = "acme/app"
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
let dir: string, home: string, github: ReturnType<typeof startFakeGitHub>
const watchers: Subprocess[] = []

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const aProject = (name: string) => {
  const checkout = join(dir, name)
  const origin = join(dir, `${name}.git`)
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], checkout)
  sh(["git", "push", "-q", "origin", "main"], checkout)
  return checkout
}
const env = () => ({
  ...process.env,
  ORQ_CONFIG: join(dir, "config.toml"),
  ORQ_REX: join(dir, "rex"),
  ORQ_GITHUB_API: github.url,
  ORQ_WATCH_INTERVAL: "0.3",
  FAKE_REX_DIR: dir,
})
const run = (...args: string[]) => Bun.spawnSync([...ORQ, ...args], { cwd: home, env: env(), stdout: "pipe", stderr: "pipe" })
const watch = () => {
  const p = Bun.spawn([...ORQ, "watch"], { cwd: home, env: env(), stdout: "pipe", stderr: "pipe" })
  watchers.push(p)
  return p
}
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
const looks = () => github.calls.filter((c) => c.path.startsWith(`/repos/${REPO}/issues/comments?`)).length
/** Starts watch and waits for its first look: only comments written after it are new. */
const watching = async () => {
  const before = looks()
  const w = watch()
  await eventually(() => looks() > before)
  return w
}
/** Waits for one more full look, so what was written before it has been seen. */
const afterNextLook = async () => {
  const n = looks()
  await eventually(() => looks() >= n + 2)
}

const repo = () => github.repo(REPO)
const say = (number: number, login: string, body: string, inline = false) => github.say(REPO, { number, login, body, inline })
const botSaid = () => Object.values(repo().comments).flat()
const rexLines = () => (existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8").trim().split("\n") : [])
const sends = () => rexLines().filter((l) => l.startsWith("send "))
const tasks = () =>
  run("status")
    .stdout.toString()
    .match(/T-\d{4}/g) ?? []
const stateOf = (id: string) => join(home, ".orq", "tasks", id, "STATE")
const requestOf = (id: string) => readFileSync(stateOf(id), "utf8")

/** A task made by `orq new` (its session is in the fake rex) with a pull request on its branch. */
const aTaskWithPull = (pull: number) => {
  const r = run("new", "--project", "app", "--playbook", "feature", "Add search")
  expect(r.exitCode).toBe(0)
  const id = /^(T-\d+)/.exec(r.stdout.toString())?.[1] ?? ""
  repo().items[pull] = { title: "Add search", body: "", branch: `orq/${id}-add-search` }
  return id
}
const setState = (id: string, to: { status: string; step: string; note: string }) =>
  writeFileSync(
    stateOf(id),
    requestOf(id)
      .replace(/^status: .*$/m, `status: ${to.status}`)
      .replace(/^step: .*$/m, `step: ${to.step}`)
      .replace(/^note:.*$/m, `note: ${to.note}`),
  )

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-cmds-"))
  aProject("app")
  home = join(dir, "homerepo")
  mkdirSync(home)
  writeFileSync(join(dir, "rex"), FAKE_REX)
  chmodSync(join(dir, "rex"), 0o755)
  writeFileSync(join(dir, "app.pem"), privateKey)
  rexSessions(dir, { app: [] })
  github = startFakeGitHub(publicKey, APP_ID)
  writeFileSync(
    join(dir, "config.toml"),
    `host = "rex"\n\n[projects]\napp = "${join(dir, "app")}"\n\n[github]\napp_id = ${APP_ID}\napp_key = "${join(dir, "app.pem")}"\n` +
      `repos = { "${REPO}" = "app" }\n\n[watch]\norq = "${ORQ.join(" ")}"\n`,
  )
  repo().permissions.alice = "write"
  repo().items[4] = { title: "Slow search", body: "It takes ages." }
})
afterEach(() => {
  for (const w of watchers.splice(0)) w.kill()
  github.stop()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq watch: comment commands", () => {
  test("B5: `@orqestrai start fix it fast` makes a task from the template and the text, and the bot replies with its id", async () => {
    repo().automations["orq.md"] = AUTOMATION
    await watching()
    say(4, "alice", "@orqestrai start fix it fast")
    const reply = await eventually(() => /T-\d{4}/.exec(botSaid()[0] ?? "")?.[0])
    expect(tasks()).toEqual([reply])
    expect(requestOf(reply)).toContain("Fix acme/app#4: Slow search\n\nIt takes ages.\n\nfix it fast")
    expect(botSaid()).toEqual([`orqestrai started the task ${reply}.`])
  }, 60000)

  test("B6: `start` on an issue that has a task starts nothing and the reply names the task and its status", async () => {
    await watching()
    say(4, "alice", "@orqestrai start")
    const id = await eventually(() => /T-\d{4}/.exec(botSaid()[0] ?? "")?.[0])
    say(4, "alice", "@orqestrai start")
    await eventually(() => botSaid().length >= 2)
    expect(tasks()).toEqual([id])
    expect(botSaid()[1]).toContain(id)
    expect(botSaid()[1]).toContain("TODO")
  }, 60000)

  test("B7: a repo with no automation gets the plain template: title, body and URL", async () => {
    await watching()
    say(4, "alice", "@orqestrai start")
    const id = await eventually(() => /T-\d{4}/.exec(botSaid()[0] ?? "")?.[0])
    expect(requestOf(id)).toContain("Slow search\n\nIt takes ages.\n\nhttps://github.com/acme/app/issues/4")
  }, 60000)

  test("B8: a comment on a task's pull request is typed into its session with the author and the link; each gets a reply", async () => {
    const id = aTaskWithPull(12)
    await watching()
    say(12, "alice", "@orqestrai review comments")
    const inline = say(12, "alice", "@orqestrai rename it", true)
    await eventually(() => sends().length >= 2)
    const link = "https://github.com/acme/app/pull/12"
    expect(sends()).toEqual([
      `send -s session:app -w window:app-0 @alice on ${link}: review comments`,
      `send -s session:app -w window:app-0 @alice on ${link}: rename it`,
    ])
    await eventually(() => botSaid().length >= 1 && repo().replies.length >= 1)
    expect(botSaid()).toEqual([`sent to ${id}'s session.`])
    expect(repo().replies).toEqual([{ to: inline, body: `sent to ${id}'s session.` }])
  }, 60000)

  test("B9: `status` on the pull request and on the issue gives the step, status and note", async () => {
    await watching()
    say(4, "alice", "@orqestrai start")
    const id = await eventually(() => /T-\d{4}/.exec(botSaid()[0] ?? "")?.[0])
    repo().items[13] = { title: "PR", body: "", branch: `orq/${id}-slow-search` }
    setState(id, { status: "WAITING FOR ME", step: "plan", note: "Spec ready" })
    say(13, "alice", "@orqestrai status")
    say(4, "alice", "@orqestrai status")
    await eventually(() => botSaid().length >= 3)
    for (const reply of botSaid().slice(1)) for (const part of [id, "plan", "WAITING FOR ME", "Spec ready"]) expect(reply).toContain(part)
  }, 60000)

  test("B10: a MERGED task gets a reply, not a send", async () => {
    const id = aTaskWithPull(12)
    setState(id, { status: "MERGED", step: "ship", note: "" })
    await watching()
    say(12, "alice", "@orqestrai fix x")
    await eventually(() => botSaid().length >= 1)
    expect(botSaid()[0]).toMatch(/merged/i)
    expect(sends()).toEqual([])
  }, 60000)

  test("B11: a pull request that is not a task's and a plain issue each get one reply pointing to `@orqestrai start`", async () => {
    repo().items[20] = { title: "Hand made", body: "", branch: "feature/by-hand" }
    await watching()
    say(20, "alice", "@orqestrai do x")
    say(4, "alice", "@orqestrai do x")
    await eventually(() => botSaid().length >= 2)
    await afterNextLook()
    expect(Object.keys(repo().comments).sort()).toEqual(["20", "4"])
    for (const reply of botSaid()) expect(reply).toContain("@orqestrai start")
    expect(botSaid()).toHaveLength(2)
    expect(tasks()).toEqual([])
  }, 60000)

  test("B12: a user with read access, a bot and a comment without the mention get no task, no send, no reply", async () => {
    aTaskWithPull(12)
    repo().permissions.bob = "read"
    await watching()
    say(12, "bob", "@orqestrai fix x")
    say(4, "coderabbitai[bot]", "@orqestrai start")
    say(4, "alice", "start this please")
    await afterNextLook()
    expect(botSaid()).toEqual([])
    expect(sends()).toEqual([])
    expect(tasks()).toHaveLength(1)
  }, 60000)

  test("a command whose handling keeps failing is given up after 3 looks with a reply, and a later command is handled", async () => {
    repo().broken.push(4)
    await watching()
    say(4, "alice", "@orqestrai status")
    repo().items[5] = { title: "Other", body: "" }
    say(5, "alice", "@orqestrai status")
    await eventually(() => botSaid().length >= 2)
    await afterNextLook()
    const gets = github.calls.filter((c) => c.method === "GET" && c.path === `/repos/${REPO}/issues/4`)
    expect(gets).toHaveLength(3)
    expect(repo().comments[4]?.[0]).toContain("could not handle this command")
    expect(repo().comments[5]?.[0]).toContain("@orqestrai start")
    expect(botSaid()).toHaveLength(2)
  }, 60000)

  test("a reply that fails after the send does not run the command again: the session gets one send", async () => {
    aTaskWithPull(12)
    repo().brokenReplies.push(12)
    await watching()
    say(12, "alice", "@orqestrai fix it")
    await eventually(() => sends().length >= 1)
    await eventually(() => github.calls.some((c) => c.method === "POST" && c.path === `/repos/${REPO}/issues/12/comments`))
    await afterNextLook()
    await afterNextLook()
    await afterNextLook()
    expect(sends()).toHaveLength(1)
  }, 90000)

  test("B13: a restart neither repeats a handled command nor loses one written while watch was stopped; a first run skips old ones", async () => {
    const id = aTaskWithPull(12)
    github.say(REPO, { number: 12, login: "alice", body: "@orqestrai status", at: new Date(Date.now() - 3_600_000) })
    const w = await watching()
    await afterNextLook()
    expect(botSaid()).toEqual([])
    say(12, "alice", "@orqestrai status")
    await eventually(() => botSaid().length >= 1)
    w.kill()
    await w.exited
    say(12, "alice", "@orqestrai fix y")
    await watching()
    await eventually(() => sends().length >= 1)
    await afterNextLook()
    expect(botSaid()).toHaveLength(2)
    expect(botSaid()[0]).toContain(id)
    expect(sends()).toHaveLength(1)
  }, 90000)
})
