// `orq watch`: a GitHub issue queued by the label trigger becomes a task as `orq new` makes it
// (STATE, worktree, session), against a test orq-server, a fake `rex` and a fake `gh`.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { FAKE_REX, rexSessions } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"
import { startServer } from "./server.ts"

const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_REX_DIR/gh-log"
`
const TOKEN = "s3cret-token"
let dir: string, checkout: string, socket: string, trig: number, server: Subprocess
const watchers: Subprocess[] = []

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}

const env = () => ({
  ...process.env,
  ORQ_CONFIG: join(dir, "config.toml"),
  ORQ_HOME: join(dir, "orq"),
  ORQ_SERVER: socket,
  ORQ_REX: join(dir, "rex"),
  ORQ_WATCH_RETRY: "0.2",
  FAKE_REX_DIR: dir,
  PATH: `${join(dir, "bin")}:${process.env.PATH}`,
})

const orq = (args: string[]) => {
  const p = Bun.spawnSync([...ORQ, ...args], { env: env(), stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

const watch = () => {
  const p = Bun.spawn([...ORQ, "watch"], { env: env(), stdout: "pipe", stderr: "pipe" })
  watchers.push(p)
  return p
}

/** An issue of `repo` arrives through the trigger port; the queued task's id on the server. */
const anIssue = async (repo: string, n: number) => {
  const res = await fetch(`http://127.0.0.1:${trig}/github/issues`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({
      repo,
      issue: { url: `https://github.com/${repo}/issues/${n}`, number: n, title: `Fix thing ${n}` },
      request: `please fix thing ${n}`,
    }),
  })
  return ((await res.json()) as { id: string }).id
}

const lines = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").trim().split("\n") : [])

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

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-watch-"))
  checkout = join(dir, "app")
  const origin = join(dir, "origin.git")
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], checkout)
  sh(["git", "push", "-q", "origin", "main"], checkout)
  mkdirSync(join(dir, "homerepo"))
  mkdirSync(join(dir, "bin"))
  writeFileSync(join(dir, "rex"), FAKE_REX)
  writeFileSync(join(dir, "bin", "gh"), FAKE_GH)
  for (const f of [join(dir, "rex"), join(dir, "bin", "gh")]) chmodSync(f, 0o755)
  rexSessions(dir, { app: [] })
  writeFileSync(
    join(dir, "config.toml"),
    `home = "${join(dir, "homerepo")}"\nhost = "rex"\n\n[projects]\napp = "${checkout}"\n\n[github]\nrepos = { "acme/app" = "${checkout}" }\n`,
  )
  socket = join(dir, "orq.sock")
  trig = 30000 + Math.floor(Math.random() * 10000)
  server = await startServer(socket, { ORQ_DATA: join(dir, "server"), ORQ_TRIGGER_TOKEN: TOKEN }, undefined, undefined, trig)
})

afterEach(async () => {
  for (const w of watchers.splice(0)) w.kill()
  server.kill()
  await server.exited
  rmSync(dir, { recursive: true, force: true })
})

describe("orq watch", () => {
  test("W1: a queued issue becomes a task with its request, a Rex window and a comment with its id", async () => {
    const queued = await anIssue("acme/app", 7)
    watch()
    const window = await eventually(() => lines("log").find((l) => l.startsWith("window new")))
    const id = /^window new -s session:app (T-\d+) /.exec(window)?.[1] ?? ""
    expect(id).toMatch(/^T-\d+$/)
    const state = readFileSync(join(dir, "orq", "tasks", id, "STATE"), "utf8")
    expect(state).toContain("project: app")
    expect(state).toContain("please fix thing 7")
    const commented = await eventually(() => lines("gh-log").find((l) => l.startsWith("issue comment")))
    expect(commented).toBe(`issue comment https://github.com/acme/app/issues/7 --body orqestrai started the task ${id}.`)
    const shown = orq(["show", queued]).out
    expect(shown).toContain(`orq-task ${id}`)
    expect(shown).not.toMatch(/worktree = null/)
  }, 60000)

  test("W2: an issue that is already started is not started again when watch reconnects", async () => {
    await anIssue("acme/app", 8)
    const first = watch()
    await eventually(() => lines("log").some((l) => l.startsWith("window new")))
    first.kill()
    await first.exited
    watch()
    await Bun.sleep(1500)
    expect(lines("log").filter((l) => l.startsWith("window new"))).toHaveLength(1)
  }, 60000)

  test("W3: an issue of a repo with no project is reported, and the watch goes on", async () => {
    await anIssue("acme/unknown", 9)
    const w = watch()
    await anIssue("acme/app", 10)
    await eventually(() => lines("log").some((l) => l.startsWith("window new")))
    w.kill()
    expect(await new Response(w.stderr as ReadableStream).text()).toContain("no project for acme/unknown")
  }, 60000)
})
