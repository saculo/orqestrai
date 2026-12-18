// `orq resume` reopens a task's session in the host and with the agent the task recorded.
// It runs as a process against a fake hc and a fake rex, with no orq-server.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

const FAKE_REX = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/rex-log"
if [ "$1" = ls ]; then echo '{"sessions":[]}'; fi
`
const FAKE_HC = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/hc-log"
case "$1" in
  ls) echo '{"terminals":[{"address":"t1","where":"p / 1"}]}' ;;
  get) echo '{"labels":{"herdr.space":"sp-proj"}}' ;;
esac
`

let dir: string, checkout: string, runDir: string, orqHome: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

/** The settings: the project `p`, and `lines` (host, agent) before [projects]. */
const settings = (lines = "") => writeFileSync(config, `${lines}\n[projects]\np = "${checkout}"\n`)

/** `orq` with the fakes; `env` sets terminal markers or variables in the child's environment. */
const orq = (args: string[], env: Record<string, string> = {}) => {
  const base = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_REX: join(dir, "rex"),
    ORQ_HC: join(dir, "hc"),
    FAKE_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
    ...env,
  } as Record<string, string | undefined>
  for (const k of ["ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL"]) delete base[k]
  const p = Bun.spawnSync([...ORQ, ...args], {
    cwd: runDir,
    env: base as Record<string, string>,
    stdout: "pipe",
    stderr: "pipe",
  })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

const log = (name: "hc-log" | "rex-log") => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim().split("\n") : [])
const hcRuns = () => log("hc-log").filter((l) => l.startsWith("run "))
const rexWindows = () => log("rex-log").filter((l) => l.startsWith("window new"))
/** The agent the session command starts: the word after the `env` assignments. */
const agentOf = (command: string) => /ORQ_STATE=\S+ (claude|agy)\b/.exec(command)?.[1]

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-newhost-"))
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
  settings()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** `orq new` for project p. Returns the task id. */
const newTask = (flags: string[] = [], env: Record<string, string> = {}) => {
  const r = orq(["new", "--project", "p", "--playbook", "feature", ...flags, "Add search"], env)
  expect(r.code).toBe(0)
  return /^(T-\d+)/.exec(r.out)?.[1] ?? ""
}
const clearLogs = () => {
  for (const n of ["hc-log", "rex-log"]) rmSync(join(dir, n), { force: true })
}
const folder = (id: string) => join(orqHome, "tasks", id)

describe("orq resume", () => {
  test("B8: from a Herdr terminal a task started in Rex reopens in Rex with its agent, and the line says the task", () => {
    settings(`host = "herdr"\n`)
    const id = newTask(["--host", "rex", "--agent", "agy"])
    clearLogs()
    const r = orq(["resume", id], { HC_TERMINAL_ID: "t9" })
    expect(r.code).toBe(0)
    const windows = rexWindows()
    expect(windows).toHaveLength(1)
    expect(windows[0]).toMatch(/ORQ_STATE=\S+ agy\b/)
    // B2: the session opens in the folder orq runs in, with the STATE under it
    expect(windows[0]).toContain(`--cwd ${runDir}`)
    expect(windows[0]).toContain(`ORQ_STATE=${join(folder(id), "STATE")}`)
    expect(hcRuns()).toEqual([])
    expect(r.out).toContain("host rex (the task), agent agy (the task)")
  })

  test("B9: --host herdr moves the task, and the next resume from a Rex terminal opens in hc", () => {
    const id = newTask(["--host", "rex"])
    clearLogs()
    const first = orq(["resume", id, "--host", "herdr"])
    expect(first.code).toBe(0)
    expect(hcRuns()).toHaveLength(1)
    expect(first.out).toContain("host herdr (--host)")
    clearLogs()
    const next = orq(["resume", id], { REX_SESSION: "s1" })
    expect(next.code).toBe(0)
    expect(hcRuns()).toHaveLength(1)
    expect(rexWindows()).toEqual([])
    expect(next.out).toContain("host herdr (the task)")
  })

  test("B9: --agent agy becomes the task's agent for the next resume", () => {
    const id = newTask()
    orq(["resume", id, "--agent", "agy"])
    clearLogs()
    const next = orq(["resume", id])
    expect(agentOf(hcRuns()[0] ?? "")).toBe("agy")
    expect(next.out).toContain("agent agy (the task)")
  })

  test("B10: an id with no folder is an error naming the id, and no host is called", () => {
    const r = orq(["resume", "T-0999"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("T-0999")
    expect(log("hc-log")).toEqual([])
    expect(log("rex-log")).toEqual([])
  })

  test("B10: a task whose worktree is gone is an error naming the worktree, and no host is called", () => {
    const id = newTask()
    const worktree = /^worktree: (.+)$/m.exec(readFileSync(join(folder(id), "STATE"), "utf8"))?.[1] ?? ""
    rmSync(worktree, { recursive: true, force: true })
    clearLogs()
    const r = orq(["resume", id])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain(worktree)
    expect(log("hc-log")).toEqual([])
    expect(log("rex-log")).toEqual([])
  })

  test("a task with no SESSION file resumes by the order of orq new, and the line says so", () => {
    const id = newTask(["--host", "rex"])
    unlinkSync(join(folder(id), "SESSION"))
    clearLogs()
    const r = orq(["resume", id], { HC_TERMINAL_ID: "t9" })
    expect(r.code).toBe(0)
    expect(hcRuns()).toHaveLength(1)
    expect(r.out).toContain("host herdr (Herdr terminal), agent claude (default)")
  })
})
