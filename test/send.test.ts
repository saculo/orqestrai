// `orq send <id> "<text>"` opens the task's session if it is not running, then types the text into it.
// It runs as a process against a fake hc and the fake rex (test/fake-rex.ts), with no orq-server.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FAKE_REX } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"

const FAKE_HC = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/hc-log"
case "$1" in
  ls) echo '{"terminals":[{"address":"t1","where":"p / 1"}]}' ;;
  get) echo '{"labels":{"herdr.space":"sp-proj"}}' ;;
  send) if [ -f "$FAKE_DIR/send-fail" ]; then echo '{"message":"terminal is busy"}' >&2; exit 1; fi ;;
esac
`

let dir: string, checkout: string, runDir: string, orqHome: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

const orq = (args: string[]) => {
  const env = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_REX: join(dir, "rex"),
    ORQ_HC: join(dir, "hc"),
    FAKE_DIR: dir,
    FAKE_REX_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
  } as Record<string, string | undefined>
  for (const k of ["ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL"]) delete env[k]
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: runDir, env: env as Record<string, string>, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

const lines = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim().split("\n") : [])
const hcLog = () => lines("hc-log")
const rexLog = () => lines("log")
/** The session the task started with is gone: the fakes list nothing, and the logs are empty. */
const clearLogs = () => {
  for (const n of ["hc-log", "log", "ls.json", "windows-session_p.json"]) rmSync(join(dir, n), { force: true })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-send-"))
  checkout = join(dir, "p")
  runDir = join(dir, "run")
  orqHome = join(runDir, ".orq")
  config = join(dir, "config.toml")
  mkdirSync(runDir)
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
  writeFileSync(config, `\n[projects]\np = "${checkout}"\n`)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const newTask = (host: "herdr" | "rex") => {
  const r = orq(["new", "--project", "p", "--playbook", "feature", "--host", host, "Add search"])
  expect(r.code).toBe(0)
  const id = /^(T-\d+)/.exec(r.out)?.[1] ?? ""
  clearLogs()
  return id
}
const setStatus = (id: string, status: string) => {
  const path = join(orqHome, "tasks", id, "STATE")
  writeFileSync(path, readFileSync(path, "utf8").replace(/^status: .*$/m, `status: ${status}`))
}

describe("orq send", () => {
  test("B14: a task not running is opened in hc, then the text is sent to its terminal", () => {
    const id = newTask("herdr")
    const r = orq(["send", id, "hello"])
    expect(r.code).toBe(0)
    const log = hcLog()
    const run = log.findIndex((l) => l.startsWith("run "))
    expect(run).toBeGreaterThanOrEqual(0)
    expect(log.indexOf(`send orq-${id.toLowerCase()} hello`)).toBeGreaterThan(run)
    expect(r.out.trim()).toBe(`sent to ${id}`)
  })

  test("B14: a task not running is opened in Rex, then the text is typed in its window and Enter is pressed", () => {
    const id = newTask("rex")
    const r = orq(["send", id, "hello there"])
    expect(r.code).toBe(0)
    const log = rexLog()
    const opened = log.findIndex((l) => l.startsWith("window new"))
    expect(opened).toBeGreaterThanOrEqual(0)
    const typed = log.findIndex((l) => /^send -s session:p -w window:p-0 hello there$/.test(l))
    expect(typed).toBeGreaterThan(opened)
    expect(log[typed + 1]).toBe("send-key -s session:p -w window:p-0 enter")
  })

  for (const status of ["MERGED", "DROPPED"]) {
    test(`B14: a ${status} task exits non-zero and nothing is opened or sent`, () => {
      const id = newTask("herdr")
      setStatus(id, status)
      const r = orq(["send", id, "hello"])
      expect(r.code).not.toBe(0)
      expect(r.err).toContain(status)
      expect(hcLog()).toEqual([])
    })
  }

  test("B14: a failed send exits non-zero with the reason", () => {
    const id = newTask("herdr")
    writeFileSync(join(dir, "send-fail"), "")
    const r = orq(["send", id, "hello"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("terminal is busy")
  })

  test("B14: a failed send in Rex exits non-zero with the reason, and Enter is not pressed", () => {
    const id = newTask("rex")
    writeFileSync(join(dir, "send-fail"), "1\nwindow is gone\n")
    const r = orq(["send", id, "hello"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("window is gone")
    expect(rexLog().some((l) => l.startsWith("send-key"))).toBe(false)
  })
})
