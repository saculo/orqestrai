// The Rex session host: `orq new` opens the task's window in the project's Rex session, against a fake
// `rex` that logs its calls, lists the sessions in sessions.json and can fail per subcommand.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { FAKE_REX, rexSessions } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"
import { startServer } from "./server.ts"

const FAKE_HC = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_HC_DIR/hc-log"
case "$1" in
  ls) echo '{"terminals":[{"address":"t1","where":"p / 1"}]}' ;;
  get) echo '{"labels":{"herdr.space":"sp-proj"}}' ;;
esac
`

let dir: string, checkout: string, home: string, orqHome: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

const orqEnv = (extra: Record<string, string> = {}) => {
  const env = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_HOME: orqHome,
    ORQ_REX: join(dir, "rex"),
    ORQ_HC: join(dir, "hc"),
    FAKE_REX_DIR: dir,
    FAKE_HC_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
    ...extra,
  } as Record<string, string | undefined>
  for (const k of ["ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL", "ORQ_HOME_REPO"]) delete env[k]
  return env as Record<string, string>
}

/** The settings: the home repo, `host`, the project `p` (and `extra` lines before [projects]). */
const settings = (lines = `host = "rex"\n`) => writeFileSync(config, `home = "${home}"\n${lines}\n[projects]\np = "${checkout}"\n`)

const orq = (args: string[], extra: Record<string, string> = {}) => {
  const p = Bun.spawnSync([...ORQ, ...args], { env: orqEnv(extra), stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}
const orqNew = (extra: Record<string, string> = {}) => orq(["new", "--project", "p", "--playbook", "feature", "Add search"], extra)

const calls = () => (existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8").trim().split("\n") : [])
/** What the fake rex does for a subcommand (ls, new, window-ls, window-new, window-close): exit `code`, print `stderr`. */
const rexFails = (sub: string, code: number, stderr = "") => writeFileSync(join(dir, `${sub}-fail`), `${code}\n${stderr}\n`)

const idOf = (out: string) => /^(T-\d+)/.exec(out)?.[1] ?? ""
const stateOf = (id: string) => join(orqHome, "tasks", id, "STATE")

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-rex-"))
  checkout = join(dir, "p")
  home = join(dir, "homerepo")
  orqHome = join(dir, "orq")
  config = join(dir, "config.toml")
  mkdirSync(home)
  const origin = join(dir, "origin.git")
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  git(checkout, "commit", "-q", "--allow-empty", "-m", "init")
  git(checkout, "push", "-q", "origin", "main")
  for (const [name, body] of [
    ["rex", FAKE_REX],
    ["hc", FAKE_HC],
  ] as const) {
    writeFileSync(join(dir, name), body)
    chmodSync(join(dir, name), 0o755)
  }
  settings()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("the task session of orq new, hosted by Rex", () => {
  test("B1: a missing Rex session is created before the window opens", () => {
    const r = orqNew()
    expect(r.code).toBe(0)
    const id = idOf(r.out)
    expect(id).toBe("T-0100")
    expect(calls()).toEqual([
      "ls --json",
      `new p --cwd ${home}`,
      expect.stringMatching(
        new RegExp(`^window new -s p T-0100 --cwd ${home} --focus=false -- env ORQ_TASK=T-0100 ORQ_STATE=${stateOf(id)} `),
      ),
    ])
  })

  test("B2: an unreachable Rex server stops the session and keeps the task", () => {
    rexFails("ls", 4)
    const r = orqNew()
    expect(r.code).not.toBe(0)
    const id = idOf(r.out)
    expect(r.err).toContain("the Rex server is not reachable")
    expect(r.err).toContain(`cd ${home} && env ORQ_TASK=T-0100 ORQ_STATE=${stateOf(id)}`)
    expect(calls().some((c) => c.startsWith("window new"))).toBe(false)
    expect(readFileSync(stateOf(id), "utf8")).toContain("status: TODO")
    expect(existsSync(join(orqHome, "worktrees", "p", `${id}-add-search`))).toBe(true)
  })

  test("B3: without rex, orq prints the command to run by hand", () => {
    const r = orqNew({ ORQ_REX: "orq-test-no-rex" })
    expect(r.code).toBe(0)
    expect(r.out).toContain(`cd ${home} && env ORQ_TASK=T-0100 ORQ_STATE=`)
  })

  test("B4: a failing rex window new is an error with rex's message", () => {
    rexFails("window-new", 1, "boom")
    const r = orqNew()
    expect(r.code).not.toBe(0)
    expect(r.err.trim()).toBe("orq: cannot start T-0100: boom")
  })

  test("B5: the project key session names the Rex session, and wins over herdr_session", () => {
    mkdirSync(join(checkout, ".orqestrai"))
    writeFileSync(join(checkout, ".orqestrai", "config.toml"), `session = "meals"\nherdr_session = "old"\n`)
    git(checkout, "add", ".")
    git(checkout, "commit", "-q", "-m", "config")
    git(checkout, "push", "-q", "origin", "main")
    const r = orqNew()
    expect(r.code).toBe(0)
    expect(calls()).toContain(`new meals --cwd ${home}`)
    expect(calls().some((c) => c.startsWith("window new -s meals T-0100 "))).toBe(true)
  })
})

describe("a listed Rex session", () => {
  test("B6: the window opens in the listed session, addressed by its id", () => {
    rexSessions(dir, { other: ["T-0100"], p: ["shell"] })
    const r = orqNew()
    expect(r.code).toBe(0)
    expect(calls()[0]).toBe("ls --json")
    expect(calls()[1]).toBe("window ls -s session:p --json")
    expect(calls()[2]).toMatch(/^window new -s session:p T-0100 --cwd /)
  })

  test("B8: an unreadable rex window ls is an error, and no window opens", () => {
    rexSessions(dir, { p: [] })
    writeFileSync(join(dir, "windows-session_p.json"), "not json")
    const r = orqNew()
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("rex window ls -s session:p: its output cannot be read")
    expect(calls().some((c) => c.startsWith("window new"))).toBe(false)
  })
})

describe("without host", () => {
  test("B7: orq uses herdr-core and never calls rex", () => {
    settings("")
    const r = orqNew()
    expect(r.code).toBe(0)
    expect(readFileSync(join(dir, "hc-log"), "utf8")).toContain("run --bg")
    expect(calls()).toEqual([])
  })
})

describe("orq clean with Rex", () => {
  const TOKEN = "s3cret-token"
  let server: Subprocess, port: number
  beforeEach(async () => {
    port = 30000 + Math.floor(Math.random() * 10000)
    server = await startServer(undefined, { ORQ_DATA: join(dir, "d"), ORQ_TRIGGER_TOKEN: TOKEN }, undefined, undefined, port)
  })
  afterEach(async () => {
    server.kill()
    await server.exited
  })

  /** A task in the server, from a GitHub issue through the trigger endpoint, then dropped. */
  const aDroppedTask = async () => {
    const res = await fetch(`http://127.0.0.1:${port}/github/issues`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({
        repo: "acme/app",
        issue: { url: "https://github.com/acme/app/issues/7", number: 7, title: "Fix it" },
        request: "please fix",
      }),
    })
    const { id } = (await res.json()) as { id: string }
    expect(orq(["set-state", id, "triage", "DROPPED"], { ORQ_DATA: join(dir, "d") }).code).toBe(0)
    return id
  }

  test("B11: orq clean closes the task's Rex window, in whichever session holds it", async () => {
    const id = await aDroppedTask()
    rexSessions(dir, { other: ["shell"], p: ["shell", id] })
    const r = orq(["clean", id], { ORQ_DATA: join(dir, "d") })
    expect(r.err).toBe("")
    expect(r.code).toBe(0)
    expect(r.out).toContain(`${id}: session ended`)
    expect(calls()).toEqual([
      "ls --json",
      "window ls -s session:other --json",
      "window ls -s session:p --json",
      "window close -s session:p window:p-1",
    ])
  })

  test("B12: orq clean with no Rex window for the task closes nothing", async () => {
    const id = await aDroppedTask()
    rexSessions(dir, { p: ["shell"] })
    const r = orq(["clean", id], { ORQ_DATA: join(dir, "d") })
    expect(r.code).toBe(0)
    expect(r.out).toContain(`${id}: no session running`)
    expect(calls().some((c) => c.startsWith("window close"))).toBe(false)
  })

  test("B13: a failing rex window close is an error with rex's message", async () => {
    const id = await aDroppedTask()
    rexSessions(dir, { p: [id] })
    rexFails("window-close", 1, "nope")
    const r = orq(["clean", id], { ORQ_DATA: join(dir, "d") })
    expect(r.err).toContain(`cannot close the Rex window of ${id}: nope`)
  })
})
